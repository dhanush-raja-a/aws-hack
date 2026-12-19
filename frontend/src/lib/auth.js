/**
 * auth.js — thin localStorage wrapper for Cognito tokens & multi-user org context.
 * No Amplify SDK dependency — just plain JSON.
 */

const KEYS = {
  idToken:      "vidoraa_id_token",
  accessToken:  "vidoraa_access_token",
  refreshToken: "vidoraa_refresh_token",
  username:     "vidoraa_username",
  userId:       "vidoraa_user_id",
  email:        "vidoraa_email",
  orgId:        "vidoraa_org_id",
};

export function decodeJwtPayload(token) {
  if (!token) return null;
  try {
    return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
  } catch {
    return null;
  }
}

export function saveTokens({ idToken, accessToken, refreshToken, username, userId, email, orgId }) {
  const payload = decodeJwtPayload(idToken);
  const resolvedUserId = userId || payload?.sub;
  const resolvedEmail = email || payload?.email;
  const resolvedUsername = username || payload?.name || payload?.email || payload?.["cognito:username"];

  if (idToken)          localStorage.setItem(KEYS.idToken,      idToken);
  if (accessToken)      localStorage.setItem(KEYS.accessToken,  accessToken);
  if (refreshToken)     localStorage.setItem(KEYS.refreshToken, refreshToken);
  if (resolvedUsername) localStorage.setItem(KEYS.username,     resolvedUsername);
  if (resolvedUserId)   localStorage.setItem(KEYS.userId,       resolvedUserId);
  if (resolvedEmail)    localStorage.setItem(KEYS.email,        resolvedEmail);
  if (orgId)            localStorage.setItem(KEYS.orgId,        orgId);
}

export function clearTokens() {
  Object.values(KEYS).forEach((k) => localStorage.removeItem(k));
}

export function getIdToken()      { return localStorage.getItem(KEYS.idToken); }
export function getAccessToken()  { return localStorage.getItem(KEYS.accessToken); }
export function getUsername()     { return localStorage.getItem(KEYS.username) || localStorage.getItem(KEYS.email) || "user"; }
export function getEmail()        { return localStorage.getItem(KEYS.email) || ""; }
export function getOrgId()        { return localStorage.getItem(KEYS.orgId) || "default-org"; }
export function getUserId()       {
  const stored = localStorage.getItem(KEYS.userId);
  if (stored) return stored;
  const payload = decodeJwtPayload(getIdToken());
  return payload?.sub || "demo-user";
}

export function isLoggedIn() {
  const token = getIdToken();
  if (!token) return false;
  const payload = decodeJwtPayload(token);
  return Boolean(payload && payload.exp > Date.now() / 1000);
}

/** Decode and return the JWT payload (no signature check — UI only). */
export function getTokenPayload() {
  return decodeJwtPayload(getIdToken());
}

