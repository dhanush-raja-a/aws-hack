import { useState, useCallback } from "react";
import {
  cognitoLogin,
  cognitoSignUp,
  cognitoConfirmSignUp,
} from "../lib/api";
import {
  saveTokens,
  clearTokens,
  isLoggedIn,
  getUsername,
  getUserId,
  getEmail,
  getOrgId,
  getIdToken,
} from "../lib/auth";
import { COGNITO_CLIENT_ID, DEMO_MODE } from "../lib/config";

/**
 * useAuth — drives Username/Password login (no MFA code on login), registration, and org context.
 */
export function useAuth() {
  const [step, setStep]               = useState(isLoggedIn() ? "loggedIn" : "idle");
  const [loading, setLoading]         = useState(false);
  const [error, setError]             = useState("");
  const [pendingUser, setPendingUser] = useState("");
  const [pendingOrg, setPendingOrg]   = useState("default-org");

  // ── Login (Username + Password) ─────────────────────────────────────────
  const login = useCallback(async (username, password, orgId = "default-org") => {
    setLoading(true);
    setError("");
    const cleanOrg = orgId.trim() || "default-org";
    try {
      if (DEMO_MODE) {
        const safeSub = "demo-" + username.toLowerCase().replace(/[^a-z0-9]/g, "-");
        const fakePayload = {
          sub: safeSub,
          username,
          org_id: cleanOrg,
          exp: Math.floor(Date.now() / 1000) + 3600,
        };
        const fakeToken = `eyJhbGciOiJub25lIn0.${btoa(JSON.stringify(fakePayload))}.demo`;
        saveTokens({
          idToken: fakeToken,
          accessToken: fakeToken,
          username,
          userId: safeSub,
          orgId: cleanOrg,
        });
        setStep("loggedIn");
      } else {
        const result = await cognitoLogin(COGNITO_CLIENT_ID, username, password);
        const auth = result.AuthenticationResult;
        if (!auth) {
          throw new Error(`Unexpected auth challenge: ${result.ChallengeName || "unknown"}`);
        }
        saveTokens({
          idToken: auth.IdToken,
          accessToken: auth.AccessToken,
          refreshToken: auth.RefreshToken,
          username,
          orgId: cleanOrg,
        });
        setStep("loggedIn");
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  // ── Sign up (Username + Email + Password + Org) ─────────────────────────
  const signUp = useCallback(async (username, password, email, orgId = "default-org") => {
    setLoading(true);
    setError("");
    const cleanOrg = orgId.trim() || "default-org";
    try {
      if (DEMO_MODE) {
        setPendingUser(username);
        setPendingOrg(cleanOrg);
        setStep("confirm");
      } else {
        await cognitoSignUp(COGNITO_CLIENT_ID, username, password, email);
        setPendingUser(username);
        setPendingOrg(cleanOrg);
        setStep("confirm");
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  // ── Confirm email (registration only) ───────────────────────────────────
  const confirmSignUp = useCallback(async (code) => {
    setLoading(true);
    setError("");
    try {
      if (DEMO_MODE) {
        setStep("idle");
      } else {
        await cognitoConfirmSignUp(COGNITO_CLIENT_ID, pendingUser, code);
        setStep("idle");
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [pendingUser]);

  // ── Logout ──────────────────────────────────────────────────────────────
  const logout = useCallback(() => {
    clearTokens();
    setStep("idle");
    setError("");
  }, []);

  return {
    step,
    setStep,
    loading,
    error,
    setError,
    login,
    signUp,
    confirmSignUp,
    logout,
    username: getUsername(),
    email:    getEmail(),
    orgId:    getOrgId() || pendingOrg,
    userId:   getUserId(),
    token:    getIdToken(),
  };
}
