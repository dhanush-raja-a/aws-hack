import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { healthCheck } from "../lib/api";
import {
  Upload, MessageSquare, FileText, Video,
  Wifi, WifiOff, Server, Database, Zap,
  ArrowRight, Snowflake, Star
} from "lucide-react";

const FEATURE_CARDS = [
  {
    to: "/chat",
    icon: MessageSquare,
    color: "var(--pine-light)",
    glow: "rgba(39,174,96,0.25)",
    title: "Upload & AI Chat",
    desc: "Upload a video to S3 and immediately start chatting with Gemini as soon as transcription is ready.",
    badge: "S3 + Gemini AI",
  },
  {
    to: "/transcript",
    icon: FileText,
    color: "var(--gold)",
    glow: "rgba(240,192,64,0.25)",
    title: "View Transcript",
    desc: "Browse the raw AWS Transcribe output stored in S3 for any video ID.",
    badge: "S3 JSON",
  },
  {
    to: "/history",
    icon: Video,
    color: "var(--candy)",
    glow: "rgba(232,67,147,0.25)",
    title: "Chat History",
    desc: "Browse, reload, and delete your past chat sessions stored in DynamoDB.",
    badge: "DynamoDB",
  },
];

function StatusRow({ label, value, ok }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: "1px solid var(--border-soft)" }}>
      <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>{label}</span>
      <span
        className={`badge ${ok ? "badge-green" : "badge-red"}`}
        style={{ fontSize: 11 }}
      >
        {value || "—"}
      </span>
    </div>
  );
}

export default function DashboardPage({ username }) {
  const [health, setHealth] = useState(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    healthCheck()
      .then(d => setHealth({ ...d, online: true }))
      .catch(() => setHealth({ online: false }))
      .finally(() => setChecking(false));
  }, []);

  return (
    <div className="page-wrapper" style={{ position: "relative", zIndex: 1 }}>
      {/* Hero */}
      <div
        style={{
          background: "linear-gradient(180deg, rgba(26,95,168,0.18) 0%, transparent 100%)",
          padding: "56px 24px 48px",
          textAlign: "center",
          position: "relative",
          overflow: "hidden",
        }}
      >
        {/* Star decorations */}
        {[
          { top: "18%", left: "6%",  size: 16, color: "var(--gold)" },
          { top: "35%", right: "8%", size: 12, color: "var(--holly-red-l)" },
          { top: "55%", left: "4%",  size: 10, color: "var(--frost)" },
        ].map((s, i) => (
          <div key={i} style={{ position: "absolute", color: s.color, opacity: 0.5, top: s.top, left: s.left, right: s.right }}>
            <Star size={s.size} fill={s.color} />
          </div>
        ))}

        <div style={{ display: "inline-flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
          <Snowflake size={36} color="var(--gold)" style={{ filter: "drop-shadow(0 0 12px rgba(240,192,64,0.7))" }} />
          <h1
            style={{
              fontFamily: "'Playfair Display', serif",
              fontWeight: 800,
              fontSize: "clamp(32px, 5vw, 52px)",
              background: "linear-gradient(135deg, #fff 0%, var(--ice) 50%, var(--frost) 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              backgroundClip: "text",
            }}
          >
            Vidoraa
          </h1>
          <Snowflake size={36} color="var(--gold)" style={{ filter: "drop-shadow(0 0 12px rgba(240,192,64,0.7))" }} />
        </div>

        <p style={{ fontSize: "clamp(14px, 2vw, 18px)", color: "var(--text-secondary)", maxWidth: 560, margin: "0 auto 24px" }}>
          AI-powered video intelligence — upload, transcribe, and chat with your videos.
          Built on AWS Lambda, S3, DynamoDB, Transcribe, and Gemini.
        </p>

        <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          {checking ? (
            <span className="badge badge-muted"><Zap size={12} /> Checking API…</span>
          ) : health?.online ? (
            <span className="badge badge-green"><Wifi size={12} /> API Online · {health.llm_provider} · {health.model_id}</span>
          ) : (
            <span className="badge badge-red"><WifiOff size={12} /> API Offline</span>
          )}
        </div>

        <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 10 }}>
          👋 Welcome back, <strong style={{ color: "var(--frost)" }}>{username}</strong>
        </p>
      </div>

      {/* Feature cards */}
      <div className="container" style={{ paddingBottom: 60 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 24, display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ color: "var(--gold)" }}>⬡</span> What would you like to do?
        </h2>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
            gap: 20,
            marginBottom: 48,
          }}
        >
          {FEATURE_CARDS.map(({ to, icon: Icon, color, glow, title, desc, badge }) => (
            <Link
              key={to}
              to={to}
              style={{ textDecoration: "none" }}
            >
              <div
                className="card"
                style={{
                  height: "100%",
                  transition: "transform 0.2s, box-shadow 0.2s, border-color 0.2s",
                  cursor: "pointer",
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.transform = "translateY(-4px)";
                  e.currentTarget.style.boxShadow = `0 8px 40px ${glow}`;
                  e.currentTarget.style.borderColor = color;
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.transform = "translateY(0)";
                  e.currentTarget.style.boxShadow = "none";
                  e.currentTarget.style.borderColor = "var(--border)";
                }}
              >
                <div
                  style={{
                    width: 48, height: 48, borderRadius: 14,
                    background: `${glow}`,
                    border: `1px solid ${color}40`,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    marginBottom: 16, color,
                  }}
                >
                  <Icon size={22} />
                </div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                  <h3 style={{ fontSize: 16, fontWeight: 700 }}>{title}</h3>
                  <span className="badge badge-blue" style={{ fontSize: 10 }}>{badge}</span>
                </div>
                <p style={{ fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.6, marginBottom: 16 }}>{desc}</p>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color }}>
                  <span>Go to {title}</span><ArrowRight size={14} />
                </div>
              </div>
            </Link>
          ))}
        </div>

        {/* Infrastructure status */}
        <div className="card" style={{ maxWidth: 500 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
            <Server size={18} color="var(--frost)" />
            <h3 style={{ fontSize: 15, fontWeight: 700 }}>Infrastructure Status</h3>
          </div>
          <StatusRow label="API Gateway (Chatbot)"    value="default stage"          ok={true} />
          <StatusRow label="API Gateway (Vidoraa)"    value="$default stage"         ok={true} />
          <StatusRow label="LLM Provider"             value={health?.llm_provider}   ok={!!health?.online} />
          <StatusRow label="Model"                    value={health?.model_id}        ok={!!health?.online} />
          <StatusRow label="S3 Bucket"                value={health?.s3_bucket || "vidoraa"} ok={true} />
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 16 }}>
            <Database size={14} color="var(--text-muted)" />
            <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
              Region: {health?.region || "ap-south-1"} · DynamoDB: chat_table, vidoraa-jobs
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
