import { useState, useRef, useEffect, useCallback } from "react";
import { useLocation } from "react-router-dom";
import { sendChat, getSession, getUploadUrl, uploadToS3, getTranscript } from "../lib/api";
import { useToast } from "../components/Toast";
import {
  MessageSquare, Send, Plus, Snowflake, Sparkles,
  Copy, ChevronDown, Video, Upload, CloudUpload, File, Loader
} from "lucide-react";

const ACCEPTED = ["video/mp4", "video/webm", "video/mov", "video/avi", "video/mkv", "video/quicktime"];

function TypingDots() {
  return (
    <div style={{ display: "flex", gap: 5, alignItems: "center", padding: "14px 18px" }}>
      {[0, 1, 2].map(i => <span key={i} className="typing-dot" />)}
    </div>
  );
}

function ProgressBar({ pct }) {
  return (
    <div style={{ background: "var(--border)", borderRadius: 999, height: 8, overflow: "hidden", width: "100%" }}>
      <div style={{
        height: "100%",
        width: `${pct}%`,
        background: "linear-gradient(90deg, var(--sky) 0%, var(--frost) 100%)",
        borderRadius: 999,
        transition: "width 0.3s",
      }} />
    </div>
  );
}

function Bubble({ msg }) {
  const isUser = msg.role === "user";
  const toast  = useToast();

  return (
    <div
      className="fade-in"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: isUser ? "flex-end" : "flex-start",
        gap: 4,
        maxWidth: "80%",
        alignSelf: isUser ? "flex-end" : "flex-start",
      }}
    >
      <span style={{ fontSize: 11, color: "var(--text-muted)", paddingInline: 4 }}>
        {isUser ? "You" : "🎄 Vidoraa"}
      </span>
      <div
        style={{
          padding: "12px 16px",
          borderRadius: isUser ? "16px 16px 4px 16px" : "16px 16px 16px 4px",
          background: isUser
            ? "linear-gradient(135deg, var(--sky-deep) 0%, var(--sky) 100%)"
            : "var(--panel)",
          border: isUser ? "none" : "1px solid var(--border)",
          color: "var(--text-primary)",
          fontSize: 14,
          lineHeight: 1.6,
          whiteSpace: "pre-wrap",
          wordBreak: "break-word",
          boxShadow: isUser ? "0 2px 12px rgba(74,144,217,0.3)" : "none",
          position: "relative",
        }}
      >
        {msg.content}

        {!isUser && (
          <button
            onClick={() => { navigator.clipboard.writeText(msg.content); toast.success("Copied!"); }}
            title="Copy response"
            style={{
              position: "absolute",
              top: 8, right: 8,
              background: "none",
              color: "var(--text-muted)",
              opacity: 0,
              transition: "opacity 0.2s",
              padding: 2,
            }}
            onMouseEnter={e => e.currentTarget.style.opacity = 1}
            onMouseLeave={e => e.currentTarget.style.opacity = 0}
          >
            <Copy size={13} />
          </button>
        )}
      </div>
      <span style={{ fontSize: 10, color: "var(--text-muted)", paddingInline: 4 }}>
        {new Date(msg.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
      </span>
    </div>
  );
}

export default function ChatPage({ token, userId, orgId }) {
  const toast      = useToast();
  const location   = useLocation();
  const bottomRef  = useRef(null);
  const inputRef   = useRef(null);
  const fileRef    = useRef(null);

  const initialState = location.state || {};
  const [messages,   setMessages]   = useState([]);
  const [input,      setInput]      = useState("");
  const [videoId,    setVideoId]    = useState(initialState.videoId || "");
  const [sessionId,  setSessionId]  = useState(initialState.sessionId || null);
  const [loading,    setLoading]    = useState(false);
  const [showScroll, setShowScroll] = useState(false);

  // Unified upload state
  const [file,       setFile]       = useState(null);
  const [drag,       setDrag]       = useState(false);
  const [uploadStep, setUploadStep] = useState(initialState.sessionId || initialState.videoId ? "chat" : "upload"); // upload | requesting | uploading | transcribing | chat
  const [progress,   setProgress]   = useState(0);

  useEffect(() => {
    if (!initialState.sessionId) return;
    getSession(initialState.sessionId, token)
      .then(data => {
        if (Array.isArray(data.messages)) setMessages(data.messages);
        if (data.video_id) setVideoId(data.video_id);
      })
      .catch(e => toast.error("Could not load session: " + e.message));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scrollToBottom = useCallback(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  useEffect(() => { scrollToBottom(); }, [messages, scrollToBottom]);

  const pickFile = (f) => {
    if (!f) return;
    if (!ACCEPTED.includes(f.type) && !f.name.match(/\.(mp4|webm|mov|avi|mkv)$/i)) {
      toast.error("Please choose a video file (MP4, WebM, MOV, AVI, MKV).");
      return;
    }
    if (f.size > 500 * 1024 * 1024) {
      toast.error("File is over 500 MB. Choose a smaller video.");
      return;
    }
    setFile(f);
  };

  const startConversationForVideo = async (vid, filename) => {
    setUploadStep("chat");
    setLoading(true);
    try {
      const kickoffPrompt =
        `I just uploaded the video "${filename}". Greet me warmly, briefly mention what the video is about from the transcript if available, and kick off the conversation (for example: "Let's start cooking this dish!" or "Let's dive in!").`;
      const data = await sendChat({ message: kickoffPrompt, video_id: vid }, token);
      setSessionId(data.session_id);
      setMessages([
        { role: "assistant", content: data.reply, timestamp: new Date().toISOString() },
      ]);
    } catch {
      // Fallback greeting if /chat endpoint isn't available yet
      setMessages([
        {
          role: "assistant",
          content: `🎬 "${filename}" is uploaded and ready! Let's start cooking this dish — what would you like to know or do first?`,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setLoading(false);
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  };

  const handleUploadAndChat = async () => {
    if (!file) return;
    setUploadStep("requesting");
    setProgress(0);
    try {
      const contentType = file.type || "video/mp4";
      const { upload_url, video_id } = await getUploadUrl(
        {
          user_id:      userId || "demo-user",
          org_id:       orgId || "default-org",
          filename:     file.name,
          content_type: contentType,
        },
      );

      setUploadStep("uploading");
      await uploadToS3(upload_url, file, setProgress, contentType);
      setVideoId(video_id);
      toast.success(`Video uploaded! ID: ${video_id}`);

      // Poll briefly for transcript readiness before popping into chat
      setUploadStep("transcribing");
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          await getTranscript(video_id, token);
          break;
        } catch {
          await new Promise(r => setTimeout(r, 2000));
        }
      }

      await startConversationForVideo(video_id, file.name);
    } catch (e) {
      setUploadStep("upload");
      toast.error("Upload failed: " + e.message);
    }
  };

  const send = async () => {
    const text = input.trim();
    if (!text || loading) return;
    setInput("");
    setLoading(true);
    setUploadStep("chat");

    const userMsg = { role: "user", content: text, timestamp: new Date().toISOString() };
    setMessages(prev => [...prev, userMsg]);

    try {
      const payload = { message: text };
      if (sessionId)      payload.session_id = sessionId;
      if (videoId.trim()) payload.video_id   = videoId.trim();

      const data = await sendChat(payload, token);
      setSessionId(data.session_id);

      setMessages(prev => [
        ...prev,
        { role: "assistant", content: data.reply, timestamp: new Date().toISOString() },
      ]);
    } catch (e) {
      toast.error("Chat error: " + e.message);
      setMessages(prev => [
        ...prev,
        { role: "assistant", content: `⚠ ${e.message}`, timestamp: new Date().toISOString(), error: true },
      ]);
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  };

  const newVideoChat = () => {
    setMessages([]);
    setSessionId(null);
    setVideoId("");
    setFile(null);
    setProgress(0);
    setUploadStep("upload");
  };

  const handleKey = (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
  };

  const isUploadingPhase = uploadStep === "requesting" || uploadStep === "uploading" || uploadStep === "transcribing";

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "calc(100vh - 60px)",
        position: "relative",
        zIndex: 1,
      }}
    >
      {/* Top bar */}
      <div
        className="glass"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: "10px 20px",
          borderBottom: "1px solid var(--border-soft)",
          flexWrap: "wrap",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--sky)" }}>
          <MessageSquare size={18} />
          <span style={{ fontWeight: 700, fontSize: 15 }}>Upload & Chat</span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: 8 }}>
          <Video size={14} color="var(--text-muted)" />
          <input
            className="input"
            value={videoId}
            onChange={e => {
              setVideoId(e.target.value);
              if (e.target.value.trim() && uploadStep === "upload") setUploadStep("chat");
            }}
            placeholder="Video ID (auto-filled on upload)"
            style={{ width: 230, padding: "6px 12px", fontSize: 13 }}
          />
        </div>

        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 }}>
          {orgId && (
            <span className="badge badge-muted" style={{ fontSize: 11 }}>
              Org: {orgId}
            </span>
          )}
          {sessionId && (
            <span className="badge badge-blue" style={{ fontSize: 11 }}>
              Session: {sessionId.slice(0, 8)}…
            </span>
          )}
          <button className="btn btn-ghost btn-sm" onClick={newVideoChat} style={{ gap: 6 }}>
            <Plus size={14} /> New Video
          </button>
        </div>
      </div>

      {/* Main area: Unified Upload or Chat */}
      <div
        style={{ flex: 1, overflowY: "auto", padding: "24px 20px", display: "flex", flexDirection: "column", gap: 16 }}
        onScroll={e => {
          const el = e.currentTarget;
          setShowScroll(el.scrollHeight - el.scrollTop - el.clientHeight > 200);
        }}
      >
        {uploadStep !== "chat" && messages.length === 0 && (
          <div style={{ maxWidth: 560, width: "100%", margin: "auto" }}>
            <div
              className="card"
              onDragOver={e => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={e => { e.preventDefault(); setDrag(false); pickFile(e.dataTransfer.files[0]); }}
              onClick={() => uploadStep === "upload" && fileRef.current?.click()}
              style={{
                border: `2px dashed ${drag ? "var(--sky)" : file ? "var(--pine-light)" : "var(--border)"}`,
                borderRadius: "var(--radius-xl)",
                padding: "44px 28px",
                textAlign: "center",
                cursor: uploadStep === "upload" ? "pointer" : "default",
                background: drag ? "rgba(74,144,217,0.07)" : "var(--panel)",
              }}
            >
              <input
                ref={fileRef}
                type="file"
                accept="video/*"
                style={{ display: "none" }}
                onChange={e => pickFile(e.target.files[0])}
              />

              {uploadStep === "upload" && !file && (
                <>
                  <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}>
                    <div style={{ padding: 18, borderRadius: "50%", background: "rgba(74,144,217,0.1)", border: "2px solid rgba(74,144,217,0.2)" }}>
                      <Upload size={32} color="var(--sky)" />
                    </div>
                  </div>
                  <p style={{ fontSize: 17, fontWeight: 700, marginBottom: 6 }}>Upload a video to start chatting</p>
                  <p style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                    Drop your video here or <span style={{ color: "var(--sky)" }}>click to browse</span>
                  </p>
                  <p style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 10 }}>
                    MP4 · WebM · MOV · AVI · MKV — AI will greet you right after upload
                  </p>
                </>
              )}

              {uploadStep === "upload" && file && (
                <>
                  <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}>
                    <div style={{ padding: 18, borderRadius: "50%", background: "rgba(39,174,96,0.1)", border: "2px solid rgba(39,174,96,0.3)" }}>
                      <File size={32} color="var(--pine-light)" />
                    </div>
                  </div>
                  <p style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>{file.name}</p>
                  <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    {(file.size / (1024 * 1024)).toFixed(1)} MB · {file.type || "video/mp4"}
                  </p>
                </>
              )}

              {isUploadingPhase && (
                <>
                  <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}>
                    <Loader size={32} color="var(--sky)" style={{ animation: "spin 1s linear infinite" }} />
                  </div>
                  <p style={{ fontWeight: 600, marginBottom: 16 }}>
                    {uploadStep === "requesting" && "Getting upload URL…"}
                    {uploadStep === "uploading" && `Uploading video… ${progress}%`}
                    {uploadStep === "transcribing" && "Preparing transcript & starting AI chat…"}
                  </p>
                  <ProgressBar pct={uploadStep === "requesting" ? 8 : uploadStep === "transcribing" ? 100 : progress} />
                </>
              )}
            </div>

            {uploadStep === "upload" && file && (
              <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
                <button className="btn btn-primary btn-lg" onClick={handleUploadAndChat} style={{ flex: 1 }}>
                  <CloudUpload size={18} /> Upload & Start Chat
                </button>
                <button className="btn btn-ghost btn-lg" onClick={() => setFile(null)}>
                  Clear
                </button>
              </div>
            )}
          </div>
        )}

        {uploadStep === "chat" && messages.length === 0 && !loading && (
          <div
            style={{
              flex: 1, display: "flex", flexDirection: "column",
              alignItems: "center", justifyContent: "center",
              gap: 14, opacity: 0.7, pointerEvents: "none", textAlign: "center",
              minHeight: 260,
            }}
          >
            <div style={{ padding: 22, borderRadius: "50%", border: "2px dashed var(--border)" }}>
              <Sparkles size={36} color="var(--gold)" />
            </div>
            <p style={{ fontSize: 16, fontWeight: 600 }}>Ask anything about your video</p>
            <p style={{ fontSize: 13, color: "var(--text-secondary)", maxWidth: 340 }}>
              Video ID: <code>{videoId || "none"}</code>. Type a message below to start!
            </p>
          </div>
        )}

        {messages.map((m, i) => <Bubble key={i} msg={m} />)}
        {loading && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 4, alignSelf: "flex-start" }}>
            <span style={{ fontSize: 11, color: "var(--text-muted)", paddingInline: 4 }}>🎄 Vidoraa</span>
            <div style={{ background: "var(--panel)", border: "1px solid var(--border)", borderRadius: "16px 16px 16px 4px" }}>
              <TypingDots />
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Scroll to bottom fab */}
      {showScroll && (
        <button
          onClick={scrollToBottom}
          style={{
            position: "absolute", bottom: 90, right: 24,
            background: "var(--panel)", border: "1px solid var(--border)",
            color: "var(--text-secondary)", borderRadius: "50%",
            width: 36, height: 36, display: "flex", alignItems: "center", justifyContent: "center",
            boxShadow: "var(--shadow)", zIndex: 10,
          }}
        >
          <ChevronDown size={18} />
        </button>
      )}

      {/* Input bar */}
      <div
        style={{
          background: "rgba(11,17,32,0.9)",
          backdropFilter: "blur(16px)",
          borderTop: "1px solid var(--border-soft)",
          padding: "14px 20px",
          display: "flex",
          gap: 10,
          flexShrink: 0,
        }}
      >
        <textarea
          ref={inputRef}
          className="input"
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={handleKey}
          placeholder="Ask something about the video… (Enter to send)"
          rows={1}
          disabled={isUploadingPhase}
          style={{
            resize: "none",
            overflow: "hidden",
            minHeight: 44,
            maxHeight: 160,
            padding: "11px 16px",
            lineHeight: 1.5,
          }}
          onInput={e => {
            e.currentTarget.style.height = "auto";
            e.currentTarget.style.height = Math.min(e.currentTarget.scrollHeight, 160) + "px";
          }}
        />
        <button
          className="btn btn-primary"
          onClick={send}
          disabled={loading || isUploadingPhase || !input.trim()}
          style={{ alignSelf: "flex-end", height: 44, padding: "0 20px" }}
        >
          {loading ? <Snowflake size={18} style={{ animation: "spin 1s linear infinite" }} /> : <Send size={18} />}
        </button>
      </div>

      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
