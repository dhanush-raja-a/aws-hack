import { useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Upload, File, CheckCircle, AlertCircle, CloudUpload, Loader, Snowflake, Languages } from "lucide-react";
import { getUploadUrl, uploadToS3, uploadBlobToS3, analyzeFrames } from "../lib/api";
import { extractVideoFrames } from "../lib/videoFrames";
import { useToast } from "../components/Toast";

const ACCEPTED = ["video/mp4", "video/webm", "video/mov", "video/avi", "video/mkv", "video/quicktime"];

const LANGUAGES = [
  { code: "auto",  label: "Auto-detect (All Languages)" },
  { code: "en-US", label: "English (US)" },
  { code: "hi-IN", label: "Hindi (India)" },
  { code: "ta-IN", label: "Tamil (India)" },
  { code: "es-ES", label: "Spanish" },
  { code: "fr-FR", label: "French" },
  { code: "de-DE", label: "German" },
  { code: "ko-KR", label: "Korean" },
  { code: "ja-JP", label: "Japanese" },
];

function ProgressBar({ pct, color = "var(--sky)" }) {
  return (
    <div style={{ background: "var(--border)", borderRadius: 999, height: 8, overflow: "hidden", width: "100%" }}>
      <div style={{
        height: "100%",
        width: `${pct}%`,
        background: `linear-gradient(90deg, ${color} 0%, var(--frost) 100%)`,
        borderRadius: 999,
        transition: "width 0.3s",
      }} />
    </div>
  );
}

export default function UploadPage({ userId, orgId, token }) {
  const toast    = useToast();
  const navigate = useNavigate();
  const inputRef = useRef(null);

  const [file,     setFile]     = useState(null);
  const [language, setLanguage] = useState("auto");
  const [drag,     setDrag]     = useState(false);
  const [phase,    setPhase]    = useState("idle"); // idle | extracting | requesting | uploading | analyzing | done | error
  const [progress, setProgress] = useState(0);
  const [result,   setResult]   = useState(null);
  const [errorMsg, setErrorMsg] = useState("");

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
    setPhase("idle");
    setResult(null);
    setErrorMsg("");
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDrag(false);
    pickFile(e.dataTransfer.files[0]);
  };

  const handleUpload = async () => {
    if (!file) return;
    setPhase("extracting");
    setProgress(0);
    setErrorMsg("");
    try {
      const contentType = file.type || "video/mp4";
      const { thumbnailBlob, frames } = await extractVideoFrames(file, 6);

      setPhase("requesting");
      const {
        upload_url,
        video_id,
        s3_key,
        expires_in,
        thumbnail_upload_url,
        frame_uploads = [],
      } = await getUploadUrl({
        user_id: userId,
        org_id: orgId || "default-org",
        filename: file.name,
        content_type: contentType,
        language_code: language,
        frame_timestamps: frames.map((f) => f.timestamp_sec),
      });

      setPhase("uploading");
      const assetUploads = [];
      if (thumbnailBlob && thumbnail_upload_url) {
        assetUploads.push(uploadBlobToS3(thumbnail_upload_url, thumbnailBlob, "image/jpeg").catch(() => null));
      }
      for (let i = 0; i < Math.min(frames.length, frame_uploads.length); i++) {
        assetUploads.push(uploadBlobToS3(frame_uploads[i].upload_url, frames[i].blob, "image/jpeg").catch(() => null));
      }

      await Promise.all([
        uploadToS3(upload_url, file, setProgress, contentType),
        ...assetUploads,
      ]);

      if (frames.length > 0) {
        setPhase("analyzing");
        await analyzeFrames(video_id, token).catch(() => null);
      }

      setPhase("done");
      setResult({ video_id, s3_key, expires_in });
      toast.success(`Video uploaded! Opening transcript workspace…`);
      navigate(`/transcript?id=${encodeURIComponent(video_id)}`);
    } catch (e) {
      setPhase("error");
      setErrorMsg(e.message);
      toast.error("Upload failed: " + e.message);
    }
  };

  const reset = () => {
    setFile(null);
    setPhase("idle");
    setProgress(0);
    setResult(null);
    setErrorMsg("");
  };

  return (
    <div className="page-wrapper" style={{ position: "relative", zIndex: 1, padding: "40px 24px 60px" }}>
      <div style={{ maxWidth: 640, margin: "0 auto" }}>

        {/* Header */}
        <div style={{ marginBottom: 32 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8 }}>
            <div style={{ background: "rgba(74,144,217,0.15)", border: "1px solid rgba(74,144,217,0.3)", padding: 10, borderRadius: "var(--radius)" }}>
              <CloudUpload size={22} color="var(--sky)" />
            </div>
            <div>
              <h1 style={{ fontSize: 24, fontWeight: 800 }}>Upload Video</h1>
              <p style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                Uploads to S3 · triggers Amazon Transcribe automatically
              </p>
            </div>
          </div>
        </div>

        {/* Drop zone */}
        <div
          className="card"
          onDragOver={e => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={handleDrop}
          onClick={() => phase === "idle" && inputRef.current?.click()}
          style={{
            border: `2px dashed ${drag ? "var(--sky)" : file ? "var(--pine-light)" : "var(--border)"}`,
            borderRadius: "var(--radius-xl)",
            padding: "48px 32px",
            textAlign: "center",
            cursor: phase === "idle" ? "pointer" : "default",
            transition: "border-color 0.2s, background 0.2s",
            background: drag ? "rgba(74,144,217,0.07)" : "var(--panel)",
            marginBottom: 24,
          }}
        >
          <input
            ref={inputRef}
            type="file"
            accept="video/*"
            style={{ display: "none" }}
            onChange={e => pickFile(e.target.files[0])}
          />

          {phase === "idle" && !file && (
            <>
              <div style={{ display: "flex", justifyContent: "center", marginBottom: 16 }}>
                <div style={{ padding: 20, borderRadius: "50%", background: "rgba(74,144,217,0.1)", border: "2px solid rgba(74,144,217,0.2)" }}>
                  <Upload size={36} color="var(--sky)" />
                </div>
              </div>
              <p style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>Drop your video here</p>
              <p style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                or <span style={{ color: "var(--sky)" }}>click to browse</span>
              </p>
              <p style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 12 }}>
                MP4 · WebM · MOV · AVI · MKV — up to 500 MB
              </p>
            </>
          )}

          {file && phase === "idle" && (
            <>
              <div style={{ display: "flex", justifyContent: "center", marginBottom: 16 }}>
                <div style={{ padding: 20, borderRadius: "50%", background: "rgba(39,174,96,0.1)", border: "2px solid rgba(39,174,96,0.3)" }}>
                  <File size={36} color="var(--pine-light)" />
                </div>
              </div>
              <p style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>{file.name}</p>
              <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
                {(file.size / (1024 * 1024)).toFixed(1)} MB · {file.type || "video"}
              </p>
            </>
          )}

          {(phase === "extracting" || phase === "requesting" || phase === "uploading" || phase === "analyzing") && (
            <>
              <div style={{ display: "flex", justifyContent: "center", marginBottom: 16 }}>
                <Loader size={36} color="var(--sky)" style={{ animation: "spin 1s linear infinite" }} />
              </div>
              <p style={{ fontWeight: 700, fontSize: 15, marginBottom: 14 }}>
                {phase === "extracting" && "1/4 · Sampling thumbnail & key frames…"}
                {phase === "requesting" && "2/4 · Preparing secure S3 upload…"}
                {phase === "uploading"  && `2/4 · Uploading video & frames… ${progress}%`}
                {phase === "analyzing"  && "3/4 · AI is seeing your video frames…"}
              </p>
              <ProgressBar
                pct={
                  phase === "extracting" ? 12
                  : phase === "requesting" ? 22
                  : phase === "uploading" ? Math.max(22, Math.min(85, progress))
                  : 92
                }
              />
              <div style={{ display: "flex", justifyContent: "center", gap: 16, flexWrap: "wrap", marginTop: 18, fontSize: 12, color: "var(--text-secondary)" }}>
                <span style={{ color: phase === "extracting" ? "var(--gold)" : "var(--pine-light)" }}>✓ Sample Frames</span>
                <span style={{ color: phase === "uploading" ? "var(--gold)" : phase === "analyzing" ? "var(--pine-light)" : "var(--text-muted)" }}>
                  {phase === "analyzing" ? "✓" : "•"} Upload Video
                </span>
                <span style={{ color: phase === "analyzing" ? "var(--gold)" : "var(--text-muted)" }}>• AI Seeing Video</span>
                <span style={{ color: "var(--text-muted)" }}>• AI Hearing &amp; Guide</span>
              </div>
            </>
          )}

          {phase === "done" && result && (
            <>
              <div style={{ display: "flex", justifyContent: "center", marginBottom: 16 }}>
                <CheckCircle size={48} color="var(--pine-light)" />
              </div>
              <p style={{ fontSize: 16, fontWeight: 700, color: "var(--pine-light)", marginBottom: 12 }}>
                ✅ Upload complete!
              </p>
              <div className="card" style={{ textAlign: "left", marginTop: 12, background: "var(--night)", border: "1px solid var(--border-soft)" }}>
                <InfoRow label="Video ID" value={result.video_id} mono />
                <InfoRow label="S3 Key"   value={result.s3_key}   mono small />
                <InfoRow label="Status"   value="Transcription queued" />
              </div>
            </>
          )}

          {phase === "error" && (
            <>
              <AlertCircle size={48} color="var(--holly-red-l)" style={{ marginBottom: 12 }} />
              <p style={{ color: "var(--holly-red-l)", fontWeight: 600, marginBottom: 8 }}>Upload failed</p>
              <p style={{ fontSize: 13, color: "var(--text-secondary)" }}>{errorMsg}</p>
            </>
          )}
        </div>

        {/* Language selector */}
        {phase === "idle" && (
          <div className="card" style={{ padding: "16px 20px", marginBottom: 20, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Languages size={18} color="var(--gold)" />
              <div>
                <p style={{ fontSize: 13, fontWeight: 600 }}>Spoken Language</p>
                <p style={{ fontSize: 11, color: "var(--text-muted)" }}>Auto-detect works for all supported languages</p>
              </div>
            </div>
            <select
              className="input"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              style={{ width: "auto", minWidth: 220, padding: "8px 12px" }}
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>{l.label}</option>
              ))}
            </select>
          </div>
        )}

        {/* Action buttons */}
        <div style={{ display: "flex", gap: 12 }}>
          {phase === "idle" && file && (
            <button className="btn btn-primary btn-lg" onClick={handleUpload} style={{ flex: 1 }}>
              <CloudUpload size={18} /> Upload to S3
            </button>
          )}
          {(phase === "done" || phase === "error") && (
            <button className="btn btn-ghost btn-lg" onClick={reset} style={{ flex: 1 }}>
              Upload another video
            </button>
          )}
          {phase === "idle" && !file && (
            <button className="btn btn-ghost btn-lg" onClick={() => inputRef.current?.click()} style={{ flex: 1 }}>
              <Upload size={18} /> Choose File
            </button>
          )}
        </div>

        {/* Info callout */}
        <div className="card" style={{ marginTop: 32, background: "rgba(11,17,32,0.5)", borderColor: "var(--border-soft)" }}>
          <div style={{ display: "flex", gap: 12 }}>
            <Snowflake size={18} color="var(--gold)" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <p style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>What happens after upload?</p>
              <ol style={{ fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.9, paddingLeft: 18 }}>
                <li>Video is stored at <code>s3://vidoraa/users/&#123;user_id&#125;/&#123;video_id&#125;_filename</code></li>
                <li>An S3 event notification triggers the <strong>Transcribe Lambda</strong></li>
                <li>Amazon Transcribe processes the video and writes JSON to <code>transcripts/&#123;video_id&#125;.json</code></li>
                <li>The job status is tracked in the <strong>vidoraa-jobs</strong> DynamoDB table</li>
                <li>Once done, use the <strong>Chat</strong> or <strong>Transcript</strong> sections with the Video ID</li>
              </ol>
            </div>
          </div>
        </div>
      </div>

      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

function InfoRow({ label, value, mono, small }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", padding: "8px 0", borderBottom: "1px solid var(--border-soft)", gap: 12 }}>
      <span style={{ fontSize: 12, color: "var(--text-secondary)", flexShrink: 0 }}>{label}</span>
      <span style={{ fontSize: small ? 11 : 12, fontFamily: mono ? "monospace" : "inherit", color: "var(--snow)", wordBreak: "break-all", textAlign: "right" }}>
        {value}
      </span>
    </div>
  );
}
