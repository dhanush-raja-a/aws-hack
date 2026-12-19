import { useState, useEffect, useCallback } from "react";
import { getSession, deleteSession } from "../lib/api";
import { useToast } from "../components/Toast";
import {
  History, Trash2, Eye, RefreshCw, MessageSquare,
  Clock, Video, ChevronDown, ChevronUp, Snowflake, Loader
} from "lucide-react";
import { useNavigate } from "react-router-dom";

const SAMPLE_SESSIONS = [
  { session_id: "demo-abc123", video_id: "vid_ea6dc894fd18", updated_at: new Date(Date.now() - 3600000).toISOString(), turn_count: 4, preview: "What are the main topics covered in this video?" },
  { session_id: "demo-def456", video_id: "vid_foo987654321", updated_at: new Date(Date.now() - 86400000).toISOString(), turn_count: 7, preview: "Can you summarize the cooking steps?" },
];

function SessionCard({ session, token, onView, onDelete }) {
  const [expanded, setExpanded]   = useState(false);
  const [messages, setMessages]   = useState(null);
  const [loading,  setLoading]    = useState(false);
  const toast = useToast();

  const loadMessages = async () => {
    if (messages) { setExpanded(e => !e); return; }
    setLoading(true);
    try {
      const data = await getSession(session.session_id, token);
      setMessages(data.messages || []);
      setExpanded(true);
    } catch (e) {
      toast.error("Could not load session: " + e.message);
    } finally {
      setLoading(false);
    }
  };

  const relativeTime = (iso) => {
    const diff = Date.now() - new Date(iso).getTime();
    const m = Math.floor(diff / 60000);
    if (m < 1)   return "just now";
    if (m < 60)  return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24)  return `${h}h ago`;
    return `${Math.floor(h / 24)}d ago`;
  };

  return (
    <div
      className="card fade-in"
      style={{ padding: 0, overflow: "hidden", transition: "border-color 0.2s" }}
    >
      {/* Header row */}
      <div
        style={{
          display: "flex", alignItems: "center", gap: 12, padding: "16px 20px",
          cursor: "pointer",
        }}
        onClick={loadMessages}
      >
        <div style={{ padding: 10, borderRadius: "var(--radius)", background: "rgba(74,144,217,0.1)", border: "1px solid rgba(74,144,217,0.2)", flexShrink: 0 }}>
          <MessageSquare size={16} color="var(--sky)" />
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
            <code style={{ fontSize: 12, color: "var(--frost)" }}>{session.session_id.slice(0, 16)}…</code>
            {session.video_id && (
              <span className="badge badge-blue" style={{ fontSize: 10 }}>
                <Video size={9} /> {session.video_id}
              </span>
            )}
            <span className="badge badge-muted" style={{ fontSize: 10 }}>
              {session.turn_count || "?"} turns
            </span>
          </div>
          {session.preview && (
            <p style={{ fontSize: 12, color: "var(--text-secondary)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              "{session.preview}"
            </p>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12, flexShrink: 0 }}>
          <span style={{ fontSize: 11, color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 4 }}>
            <Clock size={11} /> {relativeTime(session.updated_at)}
          </span>
          {loading
            ? <Loader size={16} color="var(--text-muted)" style={{ animation: "spin 1s linear infinite" }} />
            : expanded ? <ChevronUp size={16} color="var(--text-muted)" /> : <ChevronDown size={16} color="var(--text-muted)" />
          }
        </div>
      </div>

      {/* Expanded messages */}
      {expanded && messages && (
        <div style={{ borderTop: "1px solid var(--border-soft)", padding: "16px 20px", maxHeight: 320, overflowY: "auto" }}>
          {messages.length === 0 && <p style={{ fontSize: 13, color: "var(--text-muted)" }}>No messages in this session.</p>}
          {messages.map((m, i) => (
            <div
              key={i}
              style={{
                marginBottom: 10,
                display: "flex",
                flexDirection: "column",
                alignItems: m.role === "user" ? "flex-end" : "flex-start",
              }}
            >
              <span style={{ fontSize: 10, color: "var(--text-muted)", marginBottom: 3 }}>
                {m.role === "user" ? "You" : "🎄 Vidoraa"}
              </span>
              <div
                style={{
                  padding: "8px 12px",
                  borderRadius: 10,
                  background: m.role === "user" ? "var(--sky-deep)" : "var(--night)",
                  border: m.role === "user" ? "none" : "1px solid var(--border-soft)",
                  fontSize: 13,
                  maxWidth: "88%",
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                }}
              >
                {m.content}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Actions */}
      <div
        style={{
          display: "flex", gap: 8, padding: "10px 20px",
          borderTop: "1px solid var(--border-soft)",
          background: "rgba(11,17,32,0.4)",
        }}
      >
        <button
          className="btn btn-ghost btn-sm"
          style={{ gap: 6 }}
          onClick={() => onView(session.session_id, session.video_id)}
        >
          <Eye size={13} /> Open in Chat
        </button>
        <button
          className="btn btn-sm"
          style={{ gap: 6, background: "rgba(192,57,43,0.1)", color: "var(--holly-red-l)", border: "1px solid rgba(192,57,43,0.25)", marginLeft: "auto" }}
          onClick={() => onDelete(session.session_id)}
        >
          <Trash2 size={13} /> Delete
        </button>
      </div>
    </div>
  );
}

export default function HistoryPage({ token }) {
  const toast    = useToast();
  const navigate = useNavigate();

  const [sessions, setSessions] = useState(SAMPLE_SESSIONS);
  const [loading,  setLoading]  = useState(false);
  const [deleting, setDeleting] = useState(null);

  // In a real setup, you'd call a GET /sessions endpoint.
  // For now we seed with the demo entries above.
  const refresh = useCallback(async () => {
    setLoading(true);
    // No GET /sessions endpoint on the existing API — show demo data with a note.
    await new Promise(r => setTimeout(r, 600));
    setSessions(SAMPLE_SESSIONS);
    setLoading(false);
    toast.info("Showing demo sessions — connect a real user index for live data.");
  }, []);

  const handleDelete = async (sid) => {
    if (!confirm("Delete this session? This cannot be undone.")) return;
    setDeleting(sid);
    try {
      await deleteSession(sid, token);
      setSessions(prev => prev.filter(s => s.session_id !== sid));
      toast.success("Session deleted.");
    } catch (e) {
      toast.error("Delete failed: " + e.message);
    } finally {
      setDeleting(null);
    }
  };

  const handleView = (sessionId, videoId) => {
    navigate("/chat", { state: { sessionId, videoId } });
  };

  return (
    <div className="page-wrapper" style={{ position: "relative", zIndex: 1, padding: "40px 24px 60px" }}>
      <div style={{ maxWidth: 740, margin: "0 auto" }}>

        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 32, flexWrap: "wrap", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ background: "rgba(232,67,147,0.12)", border: "1px solid rgba(232,67,147,0.3)", padding: 10, borderRadius: "var(--radius)" }}>
              <History size={22} color="var(--candy)" />
            </div>
            <div>
              <h1 style={{ fontSize: 24, fontWeight: 800 }}>Chat History</h1>
              <p style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                Sessions stored in DynamoDB · <code>chat_table</code>
              </p>
            </div>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={refresh} disabled={loading} style={{ gap: 6 }}>
            <RefreshCw size={14} style={loading ? { animation: "spin 1s linear infinite" } : {}} />
            Refresh
          </button>
        </div>

        {/* Count bar */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
          <span className="badge badge-blue">{sessions.length} sessions</span>
          <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Click any session to expand messages</span>
        </div>

        {/* List */}
        {sessions.length === 0 && !loading && (
          <div style={{ textAlign: "center", padding: "60px 0", color: "var(--text-muted)" }}>
            <Snowflake size={48} style={{ opacity: 0.3, marginBottom: 16 }} />
            <p style={{ fontSize: 15 }}>No chat sessions yet</p>
            <p style={{ fontSize: 12, marginTop: 8 }}>Start a conversation in the Chat section.</p>
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {sessions.map(s => (
            <SessionCard
              key={s.session_id}
              session={s}
              token={token}
              onView={handleView}
              onDelete={handleDelete}
            />
          ))}
        </div>
      </div>

      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
