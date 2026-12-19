import { useState } from "react";
import { getTranscript } from "../lib/api";
import { useToast } from "../components/Toast";
import { FileText, Search, Download, ChevronRight, Loader, AlertCircle, Snowflake } from "lucide-react";

function WordTimestamp({ item }) {
  return (
    <span
      title={`${item.start_time}s → ${item.end_time}s`}
      style={{
        display: "inline",
        marginRight: 4,
        cursor: "default",
        padding: "1px 3px",
        borderRadius: 3,
        transition: "background 0.15s",
      }}
      onMouseEnter={e => e.currentTarget.style.background = "rgba(74,144,217,0.2)"}
      onMouseLeave={e => e.currentTarget.style.background = "transparent"}
    >
      {item.alternatives?.[0]?.content || ""}
    </span>
  );
}

function TranscriptBlock({ data }) {
  const [view, setView] = useState("plain"); // plain | detailed | raw

  if (!data) return null;

  const plainText = (() => {
    if (typeof data === "string") return data;
    const t = data?.results?.transcripts;
    if (Array.isArray(t) && t[0]?.transcript) return t[0].transcript;
    return JSON.stringify(data, null, 2);
  })();

  const items = data?.results?.items || [];
  const words = items.filter(i => i.type === "pronunciation");

  return (
    <div>
      {/* View toggle */}
      <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
        {["plain", "detailed", "raw"].map(v => (
          <button
            key={v}
            className={`btn btn-sm ${view === v ? "btn-primary" : "btn-ghost"}`}
            onClick={() => setView(v)}
          >
            {v.charAt(0).toUpperCase() + v.slice(1)}
          </button>
        ))}
        <button
          className="btn btn-ghost btn-sm"
          style={{ marginLeft: "auto" }}
          onClick={() => {
            const blob = new Blob([view === "raw" ? JSON.stringify(data, null, 2) : plainText], { type: "text/plain" });
            const url  = URL.createObjectURL(blob);
            const a    = document.createElement("a"); a.href = url; a.download = "transcript.txt"; a.click();
          }}
        >
          <Download size={14} /> Download
        </button>
      </div>

      {view === "plain" && (
        <div
          style={{
            background: "var(--night)",
            border: "1px solid var(--border-soft)",
            borderRadius: "var(--radius)",
            padding: "20px 24px",
            fontSize: 14,
            lineHeight: 1.9,
            color: "var(--text-primary)",
            whiteSpace: "pre-wrap",
            maxHeight: 480,
            overflowY: "auto",
          }}
        >
          {plainText || <span style={{ color: "var(--text-muted)" }}>No transcript text found.</span>}
        </div>
      )}

      {view === "detailed" && (
        <div
          style={{
            background: "var(--night)",
            border: "1px solid var(--border-soft)",
            borderRadius: "var(--radius)",
            padding: "20px 24px",
            fontSize: 14,
            lineHeight: 1.9,
            maxHeight: 480,
            overflowY: "auto",
          }}
        >
          {words.length > 0 ? (
            <p>
              {words.map((w, i) => <WordTimestamp key={i} item={w} />)}
            </p>
          ) : (
            <p style={{ color: "var(--text-secondary)" }}>{plainText}</p>
          )}
          {words.length > 0 && (
            <p style={{ marginTop: 16, fontSize: 11, color: "var(--text-muted)" }}>
              Hover over any word to see its timestamp.
            </p>
          )}
        </div>
      )}

      {view === "raw" && (
        <pre
          style={{
            background: "var(--night)",
            border: "1px solid var(--border-soft)",
            borderRadius: "var(--radius)",
            padding: "20px 24px",
            fontSize: 12,
            overflowX: "auto",
            overflowY: "auto",
            maxHeight: 480,
            color: "var(--frost)",
            lineHeight: 1.6,
          }}
        >
          {JSON.stringify(data, null, 2)}
        </pre>
      )}

      {/* Stats */}
      <div style={{ display: "flex", gap: 16, marginTop: 16, flexWrap: "wrap" }}>
        {[
          { label: "Words",    value: words.length || plainText.split(/\s+/).length },
          { label: "Chars",    value: plainText.length },
          { label: "Est. mins", value: Math.round(plainText.split(/\s+/).length / 130) + "m" },
        ].map(s => (
          <div key={s.label} className="card" style={{ padding: "10px 20px", textAlign: "center", flex: 1, minWidth: 80 }}>
            <p style={{ fontSize: 20, fontWeight: 800, color: "var(--sky)" }}>{s.value}</p>
            <p style={{ fontSize: 11, color: "var(--text-muted)" }}>{s.label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function TranscriptPage({ token }) {
  const toast = useToast();
  const [videoId,  setVideoId]  = useState("");
  const [loading,  setLoading]  = useState(false);
  const [data,     setData]     = useState(null);
  const [errorMsg, setErrorMsg] = useState("");

  const fetch = async () => {
    if (!videoId.trim()) { toast.error("Enter a Video ID first."); return; }
    setLoading(true);
    setErrorMsg("");
    setData(null);
    try {
      const result = await getTranscript(videoId.trim(), token);
      setData(result);
      toast.success("Transcript loaded.");
    } catch (e) {
      setErrorMsg(e.message);
      toast.error("Could not load transcript: " + e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="page-wrapper" style={{ position: "relative", zIndex: 1, padding: "40px 24px 60px" }}>
      <div style={{ maxWidth: 760, margin: "0 auto" }}>

        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 32 }}>
          <div style={{ background: "rgba(240,192,64,0.12)", border: "1px solid rgba(240,192,64,0.3)", padding: 10, borderRadius: "var(--radius)" }}>
            <FileText size={22} color="var(--gold)" />
          </div>
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 800 }}>Transcript Viewer</h1>
            <p style={{ fontSize: 13, color: "var(--text-secondary)" }}>
              Fetch AWS Transcribe output from S3 for any video
            </p>
          </div>
        </div>

        {/* Search bar */}
        <div
          className="card"
          style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 28, flexWrap: "wrap" }}
        >
          <div style={{ position: "relative", flex: 1, minWidth: 200 }}>
            <Search size={15} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)" }} />
            <input
              className="input"
              style={{ paddingLeft: 38 }}
              value={videoId}
              onChange={e => setVideoId(e.target.value)}
              onKeyDown={e => e.key === "Enter" && fetch()}
              placeholder="e.g. vid_ea6dc894fd18"
            />
          </div>
          <button className="btn btn-gold" onClick={fetch} disabled={loading} style={{ minWidth: 140 }}>
            {loading ? <><Loader size={15} style={{ animation: "spin 1s linear infinite" }} /> Loading…</> : <><ChevronRight size={15} /> Load Transcript</>}
          </button>
        </div>

        {/* Result */}
        {errorMsg && (
          <div
            className="card fade-in"
            style={{ background: "rgba(59,20,20,0.5)", borderColor: "rgba(192,57,43,0.4)", display: "flex", gap: 12, alignItems: "flex-start" }}
          >
            <AlertCircle size={20} color="var(--holly-red-l)" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <p style={{ fontWeight: 600, color: "var(--holly-red-l)", marginBottom: 4 }}>Transcript not found</p>
              <p style={{ fontSize: 13, color: "var(--text-secondary)" }}>{errorMsg}</p>
              <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 8 }}>
                Make sure the video was uploaded and transcription has completed (usually 1–3 minutes).
              </p>
            </div>
          </div>
        )}

        {data && (
          <div className="card fade-in">
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
              <Snowflake size={16} color="var(--gold)" />
              <span style={{ fontWeight: 700, fontSize: 15 }}>Transcript for <code style={{ color: "var(--frost)" }}>{videoId}</code></span>
            </div>
            <TranscriptBlock data={data} />
          </div>
        )}

        {!data && !errorMsg && !loading && (
          <div style={{ textAlign: "center", padding: "60px 0", color: "var(--text-muted)" }}>
            <FileText size={48} style={{ opacity: 0.3, marginBottom: 16 }} />
            <p style={{ fontSize: 15 }}>Enter a Video ID to load its transcript</p>
            <p style={{ fontSize: 12, marginTop: 8 }}>Transcripts are stored in <code>s3://vidoraa/transcripts/</code></p>
          </div>
        )}
      </div>

      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
