import { useState } from "react";
import { Snowflake, Eye, EyeOff, Mail, User, Building2, ArrowRight, Star } from "lucide-react";
import { DEMO_MODE } from "../lib/config";

/* ── small sub-components ──────────────────────────────────────────────── */

function FloatingOrnament({ style, color = "var(--gold)", size = 18 }) {
  return (
    <div style={{ position: "absolute", color, opacity: 0.55, ...style }}>
      <Star size={size} fill={color} />
    </div>
  );
}

function PasswordInput({ value, onChange, placeholder, name }) {
  const [show, setShow] = useState(false);
  return (
    <div style={{ position: "relative" }}>
      <input
        className="input"
        type={show ? "text" : "password"}
        value={value}
        onChange={onChange}
        placeholder={placeholder || "Password"}
        name={name}
        autoComplete="current-password"
        required
        style={{ paddingRight: 44 }}
      />
      <button
        type="button"
        onClick={() => setShow(s => !s)}
        style={{
          position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)",
          background: "none", color: "var(--text-muted)", display: "flex",
        }}
      >
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}

/* ── Login form ─────────────────────────────────────────────────────────── */
function LoginForm({ onLogin, loading, error, onSwitch }) {
  const [u, setU] = useState("");
  const [p, setP] = useState("");
  const [orgId, setOrgId] = useState("default-org");

  return (
    <form
      onSubmit={e => { e.preventDefault(); onLogin(u, p, orgId); }}
      style={{ display: "flex", flexDirection: "column", gap: 18 }}
    >
      <div className="input-group">
        <label>Username</label>
        <div style={{ position: "relative" }}>
          <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)", display: "flex" }}>
            <User size={15} />
          </span>
          <input className="input" style={{ paddingLeft: 38 }} value={u} onChange={e => setU(e.target.value)} placeholder="your-username" required autoFocus />
        </div>
      </div>

      <div className="input-group">
        <label>Password</label>
        <PasswordInput value={p} onChange={e => setP(e.target.value)} />
      </div>

      <div className="input-group">
        <label>Organization / Workspace</label>
        <div style={{ position: "relative" }}>
          <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)", display: "flex" }}>
            <Building2 size={15} />
          </span>
          <input className="input" style={{ paddingLeft: 38 }} value={orgId} onChange={e => setOrgId(e.target.value)} placeholder="e.g. acme-kitchen" />
        </div>
      </div>

      {error && <p style={{ color: "var(--holly-red-l)", fontSize: 13, background: "rgba(192,57,43,0.1)", padding: "8px 12px", borderRadius: "var(--radius-sm)", border: "1px solid rgba(192,57,43,0.25)" }}>{error}</p>}

      <button className="btn btn-primary btn-lg" type="submit" disabled={loading} style={{ marginTop: 4 }}>
        {loading ? "Signing in…" : <><span>Sign In</span><ArrowRight size={16} /></>}
      </button>

      <p style={{ textAlign: "center", fontSize: 13, color: "var(--text-secondary)" }}>
        No account?{" "}
        <button type="button" onClick={() => onSwitch("signup")} style={{ background: "none", color: "var(--frost)", fontWeight: 600, fontSize: 13 }}>
          Create one
        </button>
      </p>
    </form>
  );
}

/* ── Sign-up form ───────────────────────────────────────────────────────── */
function SignUpForm({ onSignUp, loading, error, onSwitch }) {
  const [u, setU] = useState("");
  const [e, setE] = useState("");
  const [orgId, setOrgId] = useState("default-org");
  const [p, setP] = useState("");
  const [p2, setP2] = useState("");
  const [localErr, setLocalErr] = useState("");

  const submit = (evt) => {
    evt.preventDefault();
    setLocalErr("");
    if (p !== p2) { setLocalErr("Passwords don't match"); return; }
    if (p.length < 8) { setLocalErr("Password must be at least 8 characters"); return; }
    onSignUp(u, p, e, orgId);
  };

  return (
    <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 15 }}>
      <div className="input-group">
        <label>Username</label>
        <div style={{ position: "relative" }}>
          <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)", display: "flex" }}>
            <User size={15} />
          </span>
          <input className="input" style={{ paddingLeft: 38 }} value={u} onChange={ev => setU(ev.target.value)} placeholder="choose-a-username" required autoFocus />
        </div>
      </div>

      <div className="input-group">
        <label>Email</label>
        <div style={{ position: "relative" }}>
          <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)", display: "flex" }}>
            <Mail size={15} />
          </span>
          <input className="input" style={{ paddingLeft: 38 }} type="email" value={e} onChange={ev => setE(ev.target.value)} placeholder="you@organization.com" required />
        </div>
      </div>

      <div className="input-group">
        <label>Organization / Workspace</label>
        <div style={{ position: "relative" }}>
          <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)", display: "flex" }}>
            <Building2 size={15} />
          </span>
          <input className="input" style={{ paddingLeft: 38 }} value={orgId} onChange={ev => setOrgId(ev.target.value)} placeholder="e.g. acme-kitchen" />
        </div>
      </div>

      <div className="input-group">
        <label>Password</label>
        <PasswordInput value={p} onChange={ev => setP(ev.target.value)} placeholder="At least 8 characters" name="new-password" />
      </div>
      <div className="input-group">
        <label>Confirm Password</label>
        <PasswordInput value={p2} onChange={ev => setP2(ev.target.value)} placeholder="Repeat password" name="confirm-password" />
      </div>

      {(error || localErr) && (
        <p style={{ color: "var(--holly-red-l)", fontSize: 13, background: "rgba(192,57,43,0.1)", padding: "8px 12px", borderRadius: "var(--radius-sm)", border: "1px solid rgba(192,57,43,0.25)" }}>
          {localErr || error}
        </p>
      )}

      <button className="btn btn-gold btn-lg" type="submit" disabled={loading} style={{ marginTop: 4 }}>
        {loading ? "Creating account…" : <><span>Create Account</span><ArrowRight size={16} /></>}
      </button>
      <p style={{ textAlign: "center", fontSize: 13, color: "var(--text-secondary)" }}>
        Already have one?{" "}
        <button type="button" onClick={() => onSwitch("login")} style={{ background: "none", color: "var(--frost)", fontWeight: 600, fontSize: 13 }}>
          Sign in
        </button>
      </p>
    </form>
  );
}

/* ── Confirm email form (registration only) ────────────────────────────── */
function ConfirmForm({ onConfirm, loading, error, onBack }) {
  const [code, setCode] = useState("");
  return (
    <form
      onSubmit={e => { e.preventDefault(); onConfirm(code); }}
      style={{ display: "flex", flexDirection: "column", gap: 20 }}
    >
      <div style={{ textAlign: "center" }}>
        <div style={{ display: "inline-flex", padding: 20, borderRadius: "50%", background: "rgba(240,192,64,0.1)", border: "2px solid rgba(240,192,64,0.3)", marginBottom: 16 }}>
          <Mail size={36} color="var(--gold)" />
        </div>
        <h3 style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>Check your email</h3>
        <p style={{ fontSize: 13, color: "var(--text-secondary)" }}>
          We sent a verification code to your email. Enter it below to confirm your account.
        </p>
      </div>

      <div className="input-group">
        <label>Verification Code</label>
        <input
          className="input"
          value={code}
          onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          placeholder="6-digit code"
          inputMode="numeric"
          autoFocus
          style={{ textAlign: "center", fontSize: 24, fontWeight: 700, letterSpacing: 8 }}
        />
      </div>
      {error && <p style={{ color: "var(--holly-red-l)", fontSize: 13, background: "rgba(192,57,43,0.1)", padding: "8px 12px", borderRadius: "var(--radius-sm)", border: "1px solid rgba(192,57,43,0.25)" }}>{error}</p>}

      <button className="btn btn-gold btn-lg" type="submit" disabled={loading || code.length < 6}>
        {loading ? "Confirming…" : "Confirm Account"}
      </button>
      <button type="button" className="btn btn-ghost" onClick={onBack}>← Back</button>
    </form>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   AuthPage — the outer shell
   ═══════════════════════════════════════════════════════════════════════════ */
export default function AuthPage({ auth }) {
  const [mode, setMode] = useState("login"); // login | signup

  const title = {
    idle:    mode === "login" ? "Welcome back ❄️" : "Join Vidoraa 🎄",
    confirm: "Verify your email",
  }[auth.step] || "Welcome";

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "40px 20px",
        position: "relative",
        zIndex: 1,
      }}
    >
      {/* Background gradient */}
      <div style={{
        position: "fixed", inset: 0, zIndex: 0,
        background: "radial-gradient(ellipse 80% 60% at 50% 10%, rgba(26,95,168,0.25) 0%, transparent 70%)",
        pointerEvents: "none",
      }} />

      {/* Decorative ornaments */}
      <FloatingOrnament style={{ top: "12%", left: "8%"  }} size={22} color="var(--gold)" />
      <FloatingOrnament style={{ top: "25%", right: "10%"}} size={16} color="var(--holly-red-l)" />
      <FloatingOrnament style={{ bottom: "20%", left: "12%"}} size={12} color="var(--frost)" />
      <FloatingOrnament style={{ bottom: "30%", right: "7%" }} size={20} color="var(--pine-light)" />

      <div
        className="glass fade-in"
        style={{
          width: "100%",
          maxWidth: 440,
          borderRadius: "var(--radius-xl)",
          padding: "40px 36px",
          position: "relative",
          zIndex: 1,
          boxShadow: "var(--shadow-lg)",
        }}
      >
        {/* Logo */}
        <div style={{ textAlign: "center", marginBottom: 32 }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
            <Snowflake size={28} color="var(--gold)" style={{ filter: "drop-shadow(0 0 8px rgba(240,192,64,0.6))" }} />
            <span
              style={{
                fontFamily: "'Plus Jakarta Sans', sans-serif",
                fontWeight: 800,
                fontSize: 28,
                background: "linear-gradient(135deg, var(--snow) 0%, var(--frost) 100%)",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
                backgroundClip: "text",
              }}
            >
              Vidoraa
            </span>
          </div>
          <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 6 }}>{title}</h2>
          <p style={{ fontSize: 13, color: "var(--text-secondary)" }}>
            AI-powered video intelligence
          </p>
          {DEMO_MODE && (
            <div className="badge badge-gold" style={{ marginTop: 10 }}>
              ⚠ Demo Mode — Cognito not configured
            </div>
          )}
        </div>

        {/* Form switcher */}
        {auth.step === "idle" && mode === "login"  && <LoginForm  onLogin={auth.login}  loading={auth.loading} error={auth.error} onSwitch={m => { auth.setError(""); setMode(m); }} />}
        {auth.step === "idle" && mode === "signup" && <SignUpForm onSignUp={auth.signUp} loading={auth.loading} error={auth.error} onSwitch={m => { auth.setError(""); setMode(m); }} />}
        {auth.step === "confirm" && <ConfirmForm onConfirm={auth.confirmSignUp} loading={auth.loading} error={auth.error} onBack={() => { auth.setError(""); auth.setStep("idle"); }} />}

        {/* Footer */}
        <p style={{ textAlign: "center", fontSize: 11, color: "var(--text-muted)", marginTop: 28 }}>
          🎄 Vidoraa · AWS Hackathon 2026 · ap-south-1
        </p>
      </div>
    </div>
  );
}
