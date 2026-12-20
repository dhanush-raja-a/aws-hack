import { useState, useEffect, useCallback, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { getTranscript, sendChat, analyzeFrames, generateGuide } from "../lib/api";
import { useToast } from "../components/Toast";
import {
  FileText, Search, Download, ChevronRight, Loader, AlertCircle,
  Snowflake, MessageSquare, X, Send, Sparkles, Image as ImageIcon,
  Globe, RefreshCw, Clock, BookOpen, CheckCircle2, Lightbulb
} from "lucide-react";

function formatTimestamp(secStr) {
  const sec = Math.max(0, Math.round(Number(secStr) || 0));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function BeginnerGuideView({ guide, loading, error, onRegenerate }) {
  if (loading && !guide) {
    return (
      <div style={{ padding: "36px 20px", textAlign: "center", color: "var(--text-secondary)" }}>
        <Loader size={28} color="var(--gold)" style={{ animation: "spin 1s linear infinite", marginBottom: 12 }} />
        <p style={{ fontSize: 14, fontWeight: 600 }}>Creating your beginner-friendly step-by-step guide…</p>
        <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
          Turning the transcript into simple instructions for a first-timer
        </p>
      </div>
    );
  }

  if (error && !guide) {
    return (
      <div style={{ padding: "28px 20px", textAlign: "center" }}>
        <AlertCircle size={28} color="var(--holly-red-l)" style={{ marginBottom: 10 }} />
        <p style={{ fontSize: 14, fontWeight: 600, color: "var(--holly-red-l)", marginBottom: 6 }}>Could not generate beginner guide</p>
        <p style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 14 }}>{error}</p>
        <button className="btn btn-gold btn-sm" onClick={() => onRegenerate(true)}>
          <Sparkles size={14} /> Retry Beginner Guide
        </button>
      </div>
    );
  }

  if (!guide) {
    return (
      <div style={{ padding: "36px 20px", textAlign: "center", color: "var(--text-muted)" }}>
        <BookOpen size={32} style={{ opacity: 0.4, marginBottom: 10 }} />
        <p style={{ fontSize: 13, marginBottom: 14 }}>Generate an easy-to-follow beginner guide from this transcript.</p>
        <button className="btn btn-gold btn-sm" onClick={() => onRegenerate(false)}>
          <Sparkles size={14} /> Generate Beginner Guide
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h3 style={{ fontSize: 18, fontWeight: 800, color: "var(--snow)", marginBottom: 6 }}>
            {guide.title || "Beginner Step-by-Step Guide"}
          </h3>
          {guide.overview && (
            <p style={{ fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.6 }}>{guide.overview}</p>
          )}
        </div>
        <button className="btn btn-ghost btn-sm" onClick={() => onRegenerate(true)} disabled={loading}>
          <RefreshCw size={12} style={loading ? { animation: "spin 1s linear infinite" } : {}} /> {loading ? "Updating…" : "Regenerate"}
        </button>
      </div>

      {Array.isArray(guide.prerequisites) && guide.prerequisites.length > 0 && (
        <div style={{ background: "var(--night)", border: "1px solid var(--border-soft)", borderRadius: "var(--radius)", padding: "14px 18px" }}>
          <p style={{ fontSize: 12, fontWeight: 700, color: "var(--gold)", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 10 }}>
            What You&apos;ll Need
          </p>
          <ul style={{ listStyle: "none", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 8 }}>
            {guide.prerequisites.map((item, idx) => (
              <li key={idx} style={{ fontSize: 13, color: "var(--text-primary)", display: "flex", alignItems: "flex-start", gap: 8 }}>
                <CheckCircle2 size={14} color="var(--pine-light)" style={{ flexShrink: 0, marginTop: 3 }} />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {Array.isArray(guide.steps) && guide.steps.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <p style={{ fontSize: 12, fontWeight: 700, color: "var(--frost)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
            Step-by-Step Instructions
          </p>
          {guide.steps.map((st, idx) => (
            <div
              key={idx}
              style={{
                background: "var(--night)",
                border: "1px solid var(--border-soft)",
                borderRadius: "var(--radius)",
                padding: "14px 18px",
                display: "flex",
                gap: 14,
                alignItems: "flex-start",
              }}
            >
              <div
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: "50%",
                  background: "rgba(240,192,64,0.16)",
                  border: "1px solid rgba(240,192,64,0.4)",
                  color: "var(--gold)",
                  fontSize: 12,
                  fontWeight: 800,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                {st.step_number || idx + 1}
              </div>
              <div style={{ flex: 1 }}>
                {st.title && <p style={{ fontSize: 14, fontWeight: 700, color: "var(--snow)", marginBottom: 4 }}>{st.title}</p>}
                <p style={{ fontSize: 13, color: "var(--text-primary)", lineHeight: 1.65 }}>{st.instruction}</p>
                {st.tip && (
                  <p style={{ fontSize: 12, color: "var(--frost)", marginTop: 6, display: "flex", alignItems: "flex-start", gap: 6 }}>
                    <Lightbulb size={13} color="var(--gold)" style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{st.tip}</span>
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {Array.isArray(guide.beginner_tips) && guide.beginner_tips.length > 0 && (
        <div style={{ background: "rgba(30, 107, 64, 0.14)", border: "1px solid rgba(39, 174, 96, 0.3)", borderRadius: "var(--radius)", padding: "14px 18px" }}>
          <p style={{ fontSize: 12, fontWeight: 700, color: "var(--pine-light)", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 8 }}>
            Beginner Tips
          </p>
          <ul style={{ paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
            {guide.beginner_tips.map((tip, idx) => (
              <li key={idx} style={{ fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.55 }}>{tip}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function TranscriptBlock({ data, guide, guideLoading, guideError, onRegenerateGuide }) {
  const [view, setView] = useState("guide"); // guide | plain

  if (!data || !data.results) return null;

  const plainText = (() => {
    const t = data?.results?.transcripts;
    if (Array.isArray(t) && t[0]?.transcript) return t[0].transcript;
    return "";
  })();

  const tabs = [
    { id: "guide", label: "AI Beginner Guide" },
    { id: "plain", label: "Transcript" },
  ];

  return (
    <div>
      {/* View toggle */}
      <div style={{ display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap" }}>
        {tabs.map(t => (
          <button
            key={t.id}
            className={`btn btn-sm ${view === t.id ? (t.id === "guide" ? "btn-gold" : "btn-primary") : "btn-ghost"}`}
            onClick={() => setView(t.id)}
          >
            {t.id === "guide" && <Sparkles size={12} />}
            {t.label}
          </button>
        ))}
        <button
          className="btn btn-ghost btn-sm"
          style={{ marginLeft: "auto" }}
          onClick={() => {
            const textToSave = view === "guide" && guide
              ? `${guide.title || ""}\n\n${guide.overview || ""}\n\nSteps:\n${(guide.steps || []).map((s, i) => `${i + 1}. ${s.title}: ${s.instruction}`).join("\n")}`
              : plainText;
            const blob = new Blob([textToSave], { type: "text/plain" });
            const url  = URL.createObjectURL(blob);
            const a    = document.createElement("a"); a.href = url; a.download = view === "guide" ? "beginner-guide.txt" : "transcript.txt"; a.click();
          }}
        >
          <Download size={14} /> Download
        </button>
      </div>

      {view === "guide" && (
        <BeginnerGuideView guide={guide} loading={guideLoading} error={guideError} onRegenerate={onRegenerateGuide} />
      )}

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
            maxHeight: 520,
            overflowY: "auto",
          }}
        >
          {plainText || <span style={{ color: "var(--text-muted)" }}>No transcript text found.</span>}
        </div>
      )}

      {/* Stats */}
      <div style={{ display: "flex", gap: 14, marginTop: 16, flexWrap: "wrap" }}>
        {[
          { label: "Words",     value: plainText ? plainText.split(/\s+/).length : 0 },
          { label: "Est. mins", value: Math.max(1, Math.round((plainText ? plainText.split(/\s+/).length : 0) / 130)) + "m" },
        ].map(s => (
          <div key={s.label} className="card" style={{ padding: "10px 18px", textAlign: "center", flex: 1, minWidth: 80 }}>
            <p style={{ fontSize: 18, fontWeight: 800, color: "var(--sky)" }}>{s.value}</p>
            <p style={{ fontSize: 11, color: "var(--text-muted)" }}>{s.label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function ChatDrawer({ open, onClose, videoId, filename, token }) {
  const toast = useToast();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [sessionId, setSessionId] = useState(null);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);

  useEffect(() => {
    setMessages([]);
    setSessionId(null);
  }, [videoId]);

  useEffect(() => {
    if (open) bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending, open]);

  if (!open) return null;

  const handleSend = async (e) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text || sending) return;
    setInput("");
    setMessages((prev) => [...prev, { role: "user", content: text }]);
    setSending(true);
    try {
      const res = await sendChat(
        { message: text, session_id: sessionId || undefined, video_id: videoId },
        token
      );
      setSessionId(res.session_id);
      setMessages((prev) => [...prev, { role: "assistant", content: res.reply }]);
    } catch (err) {
      toast.error("Chat error: " + err.message);
      setMessages((prev) => [...prev, { role: "assistant", content: `Error: ${err.message}` }]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        top: 60,
        right: 0,
        bottom: 0,
        width: "min(420px, 100vw)",
        zIndex: 200,
        background: "rgba(15, 26, 46, 0.96)",
        backdropFilter: "blur(20px)",
        borderLeft: "1px solid var(--border)",
        boxShadow: "-8px 0 40px rgba(0,0,0,0.5)",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: "14px 18px",
          borderBottom: "1px solid var(--border-soft)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Sparkles size={16} color="var(--gold)" />
            <span style={{ fontWeight: 700, fontSize: 14 }}>Multimodal Video AI</span>
          </div>
          <p style={{ fontSize: 11, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            Sees transcript + key frames · {filename || videoId}
          </p>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={onClose} style={{ padding: "6px 8px" }} title="Close chat">
          <X size={16} />
        </button>
      </div>

      {/* Messages */}
      <div style={{ flex: 1, overflowY: "auto", padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
        {messages.length === 0 && (
          <div style={{ textAlign: "center", padding: "36px 12px", color: "var(--text-muted)" }}>
            <MessageSquare size={32} style={{ opacity: 0.35, marginBottom: 10 }} />
            <p style={{ fontSize: 13, marginBottom: 12 }}>Ask anything about what is said or shown in this video.</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {[
                "Summarize the key steps in this video",
                "What is shown visually in the key frames?",
              ].map((q) => (
                <button
                  key={q}
                  className="btn btn-ghost btn-sm"
                  style={{ fontSize: 12, justifyContent: "flex-start" }}
                  onClick={() => setInput(q)}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => (
          <div
            key={i}
            style={{
              alignSelf: m.role === "user" ? "flex-end" : "flex-start",
              maxWidth: "85%",
              padding: "10px 14px",
              borderRadius: 12,
              fontSize: 13,
              lineHeight: 1.55,
              whiteSpace: "pre-wrap",
              background: m.role === "user" ? "var(--sky-deep)" : "var(--panel)",
              border: m.role === "user" ? "none" : "1px solid var(--border-soft)",
            }}
          >
            {m.content}
          </div>
        ))}

        {sending && (
          <div style={{ alignSelf: "flex-start", background: "var(--panel)", borderRadius: 12, padding: "10px 14px", display: "flex", gap: 5 }}>
            <span className="typing-dot" />
            <span className="typing-dot" />
            <span className="typing-dot" />
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <form
        onSubmit={handleSend}
        style={{
          padding: 12,
          borderTop: "1px solid var(--border-soft)",
          display: "flex",
          gap: 8,
          background: "var(--midnight)",
        }}
      >
        <input
          className="input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about transcript or frames…"
          style={{ padding: "9px 12px", fontSize: 13 }}
        />
        <button className="btn btn-gold btn-sm" type="submit" disabled={sending || !input.trim()}>
          <Send size={14} />
        </button>
      </form>
    </div>
  );
}

export default function TranscriptPage({ token }) {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const paramId = searchParams.get("id") || "";

  const [videoId,     setVideoId]     = useState(paramId);
  const [loading,     setLoading]     = useState(false);
  const [analyzing,   setAnalyzing]   = useState(false);
  const [guide,       setGuide]       = useState(null);
  const [guideLoading, setGuideLoading] = useState(false);
  const [guideError,   setGuideError]   = useState("");
  const [data,        setData]        = useState(null);
  const [errorMsg,    setErrorMsg]    = useState("");
  const [chatOpen,    setChatOpen]    = useState(false);
  const [previewImg,  setPreviewImg]  = useState(null);
  const autoAnalyzedRef = useRef(new Set());
  const autoGuidedRef   = useRef(new Set());

  const loadTranscript = useCallback(async (idToFetch, silent = false) => {
    const cleanId = (idToFetch || "").trim();
    if (!cleanId) {
      if (!silent) toast.error("Enter a Video ID first.");
      return;
    }
    if (!silent) {
      setLoading(true);
      setErrorMsg("");
    }
    try {
      const result = await getTranscript(cleanId, token);
      setData(result);
    } catch (e) {
      setErrorMsg(e.message);
      if (!silent) toast.error("Could not load transcript: " + e.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [token, toast]);

  const loadGuide = useCallback(async (idToFetch, force = false) => {
    const clean = (idToFetch || "").trim();
    if (!clean) return;
    setGuideLoading(true);
    setGuideError("");
    try {
      const res = await generateGuide(clean, force, token);
      setGuide(res.guide || null);
    } catch (e) {
      setGuideError(e.message || "Request failed");
      toast.error("Could not generate guide: " + e.message);
    } finally {
      setGuideLoading(false);
    }
  }, [token, toast]);

  useEffect(() => {
    if (paramId) {
      setVideoId(paramId);
      setGuide(null);
      loadTranscript(paramId, false);
    }
  }, [paramId, loadTranscript]);

  // Auto-generate beginner guide & caption frames once transcript is ready
  useEffect(() => {
    const id = data?.video_meta?.video_id || paramId;
    if (!id || !data?.results) return;

    if (!autoGuidedRef.current.has(id)) {
      autoGuidedRef.current.add(id);
      loadGuide(id, false);
    }

    const rawFrames = data?.video_meta?.frames || [];
    const needsCaptions = rawFrames.length > 0 && rawFrames.some((f) => !f.caption);
    if (needsCaptions && !autoAnalyzedRef.current.has(id)) {
      autoAnalyzedRef.current.add(id);
      analyzeFrames(id, token)
        .then(() => loadTranscript(id, true))
        .catch(() => null);
    }
  }, [data, paramId, token, loadGuide, loadTranscript]);

  // Auto-poll while transcription is processing
  useEffect(() => {
    if (data?.status !== "processing" || !paramId) return undefined;
    const timer = setInterval(() => {
      loadTranscript(paramId, true);
    }, 5000);
    return () => clearInterval(timer);
  }, [data?.status, paramId, loadTranscript]);

  const handleSearch = () => {
    const clean = videoId.trim();
    if (!clean) { toast.error("Enter a Video ID first."); return; }
    setSearchParams({ id: clean });
    loadTranscript(clean, false);
  };

  const handleAnalyzeFrames = async () => {
    const clean = (data?.video_meta?.video_id || videoId).trim();
    if (!clean) return;
    setAnalyzing(true);
    try {
      await analyzeFrames(clean, token);
      await loadTranscript(clean, true);
      toast.success("Key frames analyzed with Gemini!");
    } catch (e) {
      toast.error("Frame analysis failed: " + e.message);
    } finally {
      setAnalyzing(false);
    }
  };

  const meta = data?.video_meta;
  const frames = meta?.frames || [];
  const keyframes = frames.filter((f) => f.is_keyframe !== false);
  const displayFrames = keyframes.length > 0 ? keyframes : frames;
  const activeVideoId = meta?.video_id || paramId;

  return (
    <div className="page-wrapper" style={{ position: "relative", zIndex: 1, padding: "36px 24px 96px" }}>
      <div style={{ maxWidth: 1120, margin: "0 auto" }}>

        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 16, marginBottom: 24 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ background: "rgba(240,192,64,0.12)", border: "1px solid rgba(240,192,64,0.3)", padding: 10, borderRadius: "var(--radius)" }}>
              <FileText size={22} color="var(--gold)" />
            </div>
            <div>
              <h1 style={{ fontSize: 24, fontWeight: 800 }}>
                {meta?.filename || "Transcript & Key Frames"}
              </h1>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 2 }}>
                <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                  Transcript + AI-selected visual frames
                </span>
                {meta?.detected_language && (
                  <span className="badge badge-blue" style={{ fontSize: 10 }}>
                    <Globe size={10} /> {meta.detected_language}
                  </span>
                )}
              </div>
            </div>
          </div>

          {activeVideoId && (
            <button className="btn btn-gold btn-sm" onClick={() => setChatOpen(true)}>
              <MessageSquare size={14} /> Ask AI about Video
            </button>
          )}
        </div>

        {/* Search bar */}
        <div
          className="card"
          style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 24, flexWrap: "wrap", padding: "16px 20px" }}
        >
          <div style={{ position: "relative", flex: 1, minWidth: 200 }}>
            <Search size={15} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)" }} />
            <input
              className="input"
              style={{ paddingLeft: 38 }}
              value={videoId}
              onChange={e => setVideoId(e.target.value)}
              onKeyDown={e => e.key === "Enter" && handleSearch()}
              placeholder="Enter Video ID (e.g. vid_847cc4c71a84)"
            />
          </div>
          <button className="btn btn-primary" onClick={handleSearch} disabled={loading} style={{ minWidth: 140 }}>
            {loading ? <><Loader size={15} style={{ animation: "spin 1s linear infinite" }} /> Loading…</> : <><ChevronRight size={15} /> Load Workspace</>}
          </button>
        </div>

        {/* Error */}
        {errorMsg && (
          <div
            className="card fade-in"
            style={{ background: "rgba(59,20,20,0.5)", borderColor: "rgba(192,57,43,0.4)", display: "flex", gap: 12, alignItems: "flex-start", marginBottom: 24 }}
          >
            <AlertCircle size={20} color="var(--holly-red-l)" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <p style={{ fontWeight: 600, color: "var(--holly-red-l)", marginBottom: 4 }}>Could not load video</p>
              <p style={{ fontSize: 13, color: "var(--text-secondary)" }}>{errorMsg}</p>
            </div>
          </div>
        )}

        {/* Loading state (fills the gap while fetching transcript & frames) */}
        {loading && !data && (
          <div className="card fade-in" style={{ marginBottom: 24, padding: "28px 24px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 20 }}>
              <Loader size={24} color="var(--gold)" style={{ animation: "spin 1s linear infinite", flexShrink: 0 }} />
              <div>
                <p style={{ fontSize: 15, fontWeight: 700, color: "var(--snow)" }}>
                  Loading your video workspace…
                </p>
                <p style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                  Fetching transcript from S3, key visual frames, and preparing your AI Beginner Guide
                </p>
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 16 }}>
              <div className="skeleton" style={{ height: 220, borderRadius: "var(--radius)" }} />
              <div className="skeleton" style={{ height: 220, borderRadius: "var(--radius)" }} />
            </div>
          </div>
        )}

        {/* Live AI Pipeline Status */}
        {data && (
          <div className="card fade-in" style={{ marginBottom: 22, padding: "14px 18px", borderColor: data.status === "processing" ? "rgba(240,192,64,0.4)" : "var(--border-soft)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", fontSize: 12 }}>
                <span className="badge badge-green">1. Video Uploaded</span>
                <span className={`badge ${data.results ? "badge-green" : "badge-gold"}`}>
                  {!data.results && <Loader size={11} style={{ animation: "spin 1s linear infinite" }} />}
                  2. AI Hearing (Transcribe){data.results ? " · Ready" : " · Listening…"}
                </span>
                <span className={`badge ${analyzing ? "badge-gold" : displayFrames.some(f => f.caption) ? "badge-green" : "badge-blue"}`}>
                  {analyzing && <Loader size={11} style={{ animation: "spin 1s linear infinite" }} />}
                  3. AI Seeing Video{analyzing ? " · Watching…" : displayFrames.some(f => f.caption) ? " · Captioned" : ` · ${displayFrames.length} frames`}
                </span>
                <span className={`badge ${guideLoading ? "badge-gold" : guide ? "badge-green" : "badge-muted"}`}>
                  {guideLoading && <Loader size={11} style={{ animation: "spin 1s linear infinite" }} />}
                  4. AI Beginner Guide{guideLoading ? " · Writing…" : guide ? " · Ready" : " · Waiting"}
                </span>
              </div>
              {data.status === "processing" && (
                <button className="btn btn-ghost btn-sm" onClick={() => loadTranscript(activeVideoId, false)}>
                  <RefreshCw size={13} /> Refresh
                </button>
              )}
            </div>
          </div>
        )}

        {/* Main 2-column workspace: Transcript + Key Frames */}
        {data && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: displayFrames.length > 0 ? "minmax(0, 1.45fr) minmax(280px, 1fr)" : "1fr",
              gap: 22,
              alignItems: "start",
            }}
          >
            {/* Left: Transcript */}
            <div className="card fade-in">
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
                <Snowflake size={16} color="var(--gold)" />
                <span style={{ fontWeight: 700, fontSize: 15 }}>
                  Transcript · <code style={{ color: "var(--frost)" }}>{activeVideoId}</code>
                </span>
              </div>
              {data.results ? (
                <TranscriptBlock
                  data={data}
                  guide={guide}
                  guideLoading={guideLoading}
                  guideError={guideError}
                  onRegenerateGuide={(force) => loadGuide(activeVideoId, force)}
                />
              ) : (
                <div style={{ padding: "40px 20px", textAlign: "center", color: "var(--text-muted)" }}>
                  <Clock size={32} style={{ opacity: 0.4, marginBottom: 10 }} />
                  <p style={{ fontSize: 13 }}>Waiting for transcript from S3…</p>
                </div>
              )}
            </div>

            {/* Right: Key Visual Frames */}
            {displayFrames.length > 0 && (
              <div className="card fade-in">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 16 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <ImageIcon size={16} color="var(--gold)" />
                    <span style={{ fontWeight: 700, fontSize: 15 }}>Key Visual Frames</span>
                  </div>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={handleAnalyzeFrames}
                    disabled={analyzing}
                    style={{ fontSize: 11, padding: "5px 10px" }}
                  >
                    <Sparkles size={12} color="var(--gold)" /> {analyzing ? "Analyzing…" : "AI Captions"}
                  </button>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 14, maxHeight: 620, overflowY: "auto", paddingRight: 4 }}>
                  {displayFrames.map((f) => (
                    <div
                      key={f.index}
                      onClick={() => setPreviewImg(f)}
                      style={{
                        background: "var(--night)",
                        border: "1px solid var(--border-soft)",
                        borderRadius: "var(--radius)",
                        overflow: "hidden",
                        cursor: "pointer",
                        transition: "border-color 0.2s",
                      }}
                      onMouseEnter={(e) => { e.currentTarget.style.borderColor = "var(--frost)"; }}
                      onMouseLeave={(e) => { e.currentTarget.style.borderColor = "var(--border-soft)"; }}
                    >
                      <div style={{ position: "relative", aspectRatio: "16 / 9", background: "#090f1c" }}>
                        <img
                          src={f.url}
                          alt={f.caption || `Frame at ${f.timestamp_sec}s`}
                          style={{ width: "100%", height: "100%", objectFit: "cover" }}
                        />
                        <span
                          className="badge badge-gold mono"
                          style={{ position: "absolute", bottom: 8, left: 8, fontSize: 10, background: "rgba(11,17,32,0.85)" }}
                        >
                          {formatTimestamp(f.timestamp_sec)}
                        </span>
                      </div>
                      {f.caption && (
                        <p style={{ padding: "10px 12px", fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.5 }}>
                          {f.caption}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {!data && !errorMsg && !loading && (
          <div style={{ textAlign: "center", padding: "60px 0", color: "var(--text-muted)" }}>
            <FileText size={48} style={{ opacity: 0.3, marginBottom: 16 }} />
            <p style={{ fontSize: 15 }}>Enter a Video ID or click a video from Home to open its workspace</p>
            <p style={{ fontSize: 12, marginTop: 8 }}>Transcripts are stored in <code>s3://vidoraa/transcripts/</code></p>
          </div>
        )}
      </div>

      {/* Floating docked Chat icon */}
      {activeVideoId && !chatOpen && (
        <button
          className="btn btn-gold"
          onClick={() => setChatOpen(true)}
          style={{
            position: "fixed",
            bottom: 24,
            right: 24,
            zIndex: 150,
            borderRadius: 999,
            padding: "13px 20px",
            boxShadow: "0 8px 32px rgba(240,192,64,0.35)",
          }}
        >
          <MessageSquare size={18} /> Ask AI
        </button>
      )}

      {/* Slide-over Multimodal Chat Drawer */}
      <ChatDrawer
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        videoId={activeVideoId}
        filename={meta?.filename}
        token={token}
      />

      {/* Frame Lightbox */}
      {previewImg && (
        <div
          onClick={() => setPreviewImg(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 300,
            background: "rgba(5, 10, 20, 0.86)",
            backdropFilter: "blur(8px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
          }}
        >
          <div
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 820, width: "100%", padding: 16 }}
          >
            <img
              src={previewImg.url}
              alt={previewImg.caption || "Key frame"}
              style={{ width: "100%", borderRadius: "var(--radius)", maxHeight: "70vh", objectFit: "contain" }}
            />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12, gap: 12 }}>
              <div>
                <span className="badge badge-gold mono" style={{ marginRight: 8 }}>
                  {formatTimestamp(previewImg.timestamp_sec)}
                </span>
                <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                  {previewImg.caption || "Extracted key frame"}
                </span>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => setPreviewImg(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
