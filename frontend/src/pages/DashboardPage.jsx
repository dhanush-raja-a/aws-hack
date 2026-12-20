import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { healthCheck, listVideos } from "../lib/api";
import {
  CloudUpload, MessageSquare, FileText, Video,
  Wifi, WifiOff, Server, Database, Zap,
  ArrowRight, Snowflake, Star, Film, Globe, Clock, RefreshCw
} from "lucide-react";

const FEATURE_CARDS = [
  {
    to: "/upload",
    icon: CloudUpload,
    color: "var(--pine-light)",
    glow: "rgba(39,174,96,0.25)",
    title: "Upload Video",
    desc: "Upload any language video to S3, sample key visual frames, and open its transcript workspace.",
    badge: "Multi-Language",
  },
  {
    to: "/transcript",
    icon: FileText,
    color: "var(--gold)",
    glow: "rgba(240,192,64,0.25)",
    title: "Transcript & Frames",
    desc: "Inspect transcripts side-by-side with AI-selected key frames and open the floating AI chat anytime.",
    badge: "Visual + Text",
  },
  {
    to: "/history",
    icon: MessageSquare,
    color: "var(--candy)",
    glow: "rgba(232,67,147,0.25)",
    title: "Chat History",
    desc: "Browse, reload, and delete your past multimodal chat sessions stored in DynamoDB.",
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

function VideoCard({ video }) {
  const isReady = video.status === "ready" || video.status === "uploaded";
  const langLabel = video.detected_language || (video.language_code && video.language_code !== "auto" ? video.language_code : "Auto");
  const dateLabel = video.created_at
    ? new Date(video.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })
    : "";

  return (
    <Link to={`/transcript?id=${encodeURIComponent(video.video_id)}`} style={{ textDecoration: "none" }}>
      <div
        className="card"
        style={{
          padding: 0,
          overflow: "hidden",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          transition: "transform 0.2s, box-shadow 0.2s, border-color 0.2s",
          cursor: "pointer",
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.transform = "translateY(-4px)";
          e.currentTarget.style.boxShadow = "var(--glow-blue)";
          e.currentTarget.style.borderColor = "var(--frost)";
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.transform = "translateY(0)";
          e.currentTarget.style.boxShadow = "none";
          e.currentTarget.style.borderColor = "var(--border)";
        }}
      >
        {/* Thumbnail */}
        <div
          style={{
            position: "relative",
            aspectRatio: "16 / 9",
            background: "linear-gradient(135deg, var(--night) 0%, #182947 100%)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
            borderBottom: "1px solid var(--border-soft)",
          }}
        >
          {video.thumbnail_url ? (
            <img
              src={video.thumbnail_url}
              alt={video.filename}
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, color: "var(--text-muted)" }}>
              <Film size={28} style={{ opacity: 0.6 }} />
              <span style={{ fontSize: 11 }}>No thumbnail</span>
            </div>
          )}

          <span
            className={`badge ${isReady ? "badge-green" : "badge-gold"}`}
            style={{ position: "absolute", top: 10, right: 10, fontSize: 10, backdropFilter: "blur(8px)" }}
          >
            {video.status || "uploaded"}
          </span>
        </div>

        {/* Details */}
        <div style={{ padding: "14px 16px", flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
          <p
            style={{
              fontSize: 14,
              fontWeight: 600,
              color: "var(--text-primary)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
            title={video.filename}
          >
            {video.filename || video.video_id}
          </p>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11, color: "var(--text-muted)", marginTop: "auto" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <Globe size={11} color="var(--frost)" /> {langLabel}
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <Clock size={11} /> {dateLabel}
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}

export default function DashboardPage({ username }) {
  const [health, setHealth] = useState(null);
  const [checking, setChecking] = useState(true);
  const [videos, setVideos] = useState([]);
  const [loadingVideos, setLoadingVideos] = useState(true);

  const loadVideos = () => {
    setLoadingVideos(true);
    listVideos()
      .then((d) => setVideos(d.videos || []))
      .catch(() => setVideos([]))
      .finally(() => setLoadingVideos(false));
  };

  useEffect(() => {
    healthCheck()
      .then(d => setHealth({ ...d, online: true }))
      .catch(() => setHealth({ online: false }))
      .finally(() => setChecking(false));
    loadVideos();
  }, []);

  return (
    <div className="page-wrapper" style={{ position: "relative", zIndex: 1 }}>
      {/* Hero */}
      <div
        style={{
          background: "linear-gradient(180deg, rgba(26,95,168,0.18) 0%, transparent 100%)",
          padding: "48px 24px 36px",
          textAlign: "center",
          position: "relative",
          overflow: "hidden",
        }}
      >
        {[
          { top: "18%", left: "6%",  size: 16, color: "var(--gold)" },
          { top: "35%", right: "8%", size: 12, color: "var(--holly-red-l)" },
          { top: "55%", left: "4%",  size: 10, color: "var(--frost)" },
        ].map((s, i) => (
          <div key={i} style={{ position: "absolute", color: s.color, opacity: 0.5, top: s.top, left: s.left, right: s.right }}>
            <Star size={s.size} fill={s.color} />
          </div>
        ))}

        <div style={{ display: "inline-flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
          <Snowflake size={32} color="var(--gold)" style={{ filter: "drop-shadow(0 0 12px rgba(240,192,64,0.7))" }} />
          <h1
            className="font-display"
            style={{
              fontWeight: 800,
              fontSize: "clamp(32px, 5vw, 48px)",
              background: "linear-gradient(135deg, #fff 0%, var(--ice) 50%, var(--frost) 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              backgroundClip: "text",
            }}
          >
            Vidoraa
          </h1>
          <Snowflake size={32} color="var(--gold)" style={{ filter: "drop-shadow(0 0 12px rgba(240,192,64,0.7))" }} />
        </div>

        <p style={{ fontSize: "clamp(14px, 2vw, 17px)", color: "var(--text-secondary)", maxWidth: 580, margin: "0 auto 22px" }}>
          Multi-language video intelligence — inspect transcripts side-by-side with AI-selected key frames and chat with Gemini Vision.
        </p>

        <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
          <Link to="/upload" className="btn btn-gold">
            <CloudUpload size={16} /> Upload a Video
          </Link>
          {checking ? (
            <span className="badge badge-muted"><Zap size={12} /> Checking API…</span>
          ) : health?.online ? (
            <span className="badge badge-green"><Wifi size={12} /> API Online · {health.llm_provider} · {health.model_id}</span>
          ) : (
            <span className="badge badge-red"><WifiOff size={12} /> API Offline</span>
          )}
        </div>

        <p style={{ fontSize: 13, color: "var(--text-muted)" }}>
          Welcome back, <strong style={{ color: "var(--frost)" }}>{username}</strong>
        </p>
      </div>

      <div className="container" style={{ paddingBottom: 60 }}>
        {/* Uploaded Videos Gallery */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, display: "flex", alignItems: "center", gap: 10 }}>
            <Video size={18} color="var(--gold)" /> Your Uploaded Videos
          </h2>
          <button className="btn btn-ghost btn-sm" onClick={loadVideos} disabled={loadingVideos}>
            <RefreshCw size={13} /> Refresh
          </button>
        </div>

        {loadingVideos ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 18, marginBottom: 44 }}>
            {[1, 2, 3].map((n) => (
              <div key={n} className="skeleton" style={{ height: 210, borderRadius: "var(--radius-lg)" }} />
            ))}
          </div>
        ) : videos.length === 0 ? (
          <div className="card" style={{ textAlign: "center", padding: "36px 24px", marginBottom: 44 }}>
            <Film size={32} color="var(--text-muted)" style={{ marginBottom: 10, opacity: 0.5 }} />
            <p style={{ fontSize: 14, color: "var(--text-secondary)", marginBottom: 14 }}>No videos uploaded yet.</p>
            <Link to="/upload" className="btn btn-primary btn-sm">
              <CloudUpload size={14} /> Upload your first video
            </Link>
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
              gap: 18,
              marginBottom: 48,
            }}
          >
            {videos.map((v) => (
              <VideoCard key={v.video_id} video={v} />
            ))}
          </div>
        )}

        {/* Feature cards */}
        <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 20, display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ color: "var(--gold)" }}>⬡</span> Quick Actions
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
            <Link key={to} to={to} style={{ textDecoration: "none" }}>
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
                  <span>Open {title}</span><ArrowRight size={14} />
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
