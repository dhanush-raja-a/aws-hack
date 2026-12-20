# Vidoraa — Winter Hack 2026 Roadmap (`todo.md`)

> **Goal:** Turn Vidoraa into a polished, multi-language, visual-first **Winter & Christmas Hackathon** app where users upload videos, inspect transcripts + AI-selected key video frames side-by-side, and optionally chat with an AI that sees both the transcript and the video frames.

---

## 0. Current AWS & Bedrock Audit Findings
- **Amazon Bedrock (`ap-south-1`):** Inference profiles (`apac.amazon.nova-lite-v1:0`, `global.twelvelabs.pegasus-1-5-v1:0`, `in.anthropic.claude-sonnet-5`) are listed, but `bedrock-runtime:Converse` currently returns `ValidationException: Operation not allowed` on this account.
  - **Plan:** Use **Google Gemini (`gemini-3.5-flash-lite`)** (already live & multimodal for text + images/frames) as the primary AI engine, with a Bedrock fallback once Bedrock model access is enabled in the AWS Console.
- **Working AWS Endpoints:** `POST /videos/upload-url` (`r3oqxszyaj`), `GET /health`, `POST /chat`, `GET /chat/{id}`, `DELETE /chat/{id}` (`gid01tdlmk`).
- **Missing / Broken AWS Endpoints:**
  - `GET /transcript/{id}` on `r3oqxszyaj` (returns `404` — `get_lamda` exists but isn't wired to API Gateway yet).
  - `GET /videos` (list uploaded videos + thumbnails for Home page).
  - `GET /sessions` on `gid01tdlmk` (for live History page instead of hardcoded demo data).
  - `s3-lambd` currently only supports English transcription (needs multi-language support).

---

## 1. Winter & Christmas UI + Clean Formal Typography
- [x] **Clean Formal Font:** Replace ornate display font (`Playfair Display`) with a crisp, modern, formal pairing (e.g. `Plus Jakarta Sans` / `Inter` for UI & headings, `JetBrains Mono` for IDs/timestamps) in `frontend/index.html` and `frontend/src/index.css`.
- [x] **Winter + Christmas Hackathon Theme:** Refine the midnight-frost palette, subtle snowfall (`Snow.jsx`), frosted glass cards, and tasteful Christmas accents (warm gold, pine green, holly red badges) so it feels festive yet clean and professional for hackathon judges.

---

## 2. Multi-Language Transcription (`s3-lambd`)
- [x] **All-Language Auto-Detection:** Update `s3-lambd` (`transcribe.start_transcription_job`) to use `IdentifyLanguage=True` (instead of a hardcoded `LanguageCode="en-US"`) so any spoken language (English, Hindi, Tamil, Spanish, Korean, Japanese, etc.) is transcribed automatically.
- [x] **Optional Language Hint:** Allow the upload form / `vidoraa-generate-upload-url` to pass an optional `language_code` (or `"auto"`) stored in `vidoraa-jobs` and used by `s3-lambd`.
- [x] **CORS & Transcript Metadata:** Return detected `language_code` alongside the transcript so the UI can display which language was detected.

---

## 3. Video Frame Extraction & Multimodal AI Analysis
- [x] **Key Frame + Thumbnail Extraction:**
  - Extract a **cover thumbnail** (`thumbnails/{video_id}.jpg`) and **key frames** (`frames/{video_id}/frame_001.jpg`, etc. with timestamps) when a video is uploaded (via browser canvas frame sampling on upload or a dedicated Lambda/FFmpeg step).
  - *Fast, zero-infrastructure-bloat option for hackathon:* Sample key frames + thumbnail directly in the browser right before/during upload (using `<video>` + `<canvas>`) and upload them to `s3://vidoraa/frames/{video_id}/...` via presigned URLs, OR run an AWS Lambda with FFmpeg layer.
- [x] **AI Frame Selection & Visual Explanation:**
  - Send extracted frames + transcript segments to **Gemini (`gemini-3.5-flash-lite` multimodal)** to:
    1. Pick the **most informative/unclear-step frames** (e.g. key cooking steps, diagrams, actions).
    2. Generate short visual captions/annotations tied to transcript timestamps.
  - Store frame metadata (`s3_key`, `timestamp_sec`, `caption`) in `vidoraa-jobs` in DynamoDB.
- [x] **Multimodal AI Chat:** Update `chatbot` (`app.py`) so when the user asks a question about something unclear in the video, the AI receives **both the transcript and the relevant keyframe images**!

---

## 4. Transcript-First UX + Home Page Video Gallery
- [x] **Home Page (`DashboardPage.jsx`):**
  - Replace/augment the static cards with a **Your Uploaded Videos** grid showing each video's **thumbnail image** (not an embedded video player), title, upload date, detected language, and status badge (`transcribing` / `ready`).
  - Clicking any video card opens its **Video Workspace** (`/video/:videoId` or `/transcript?id=...`).
- [x] **Post-Upload Flow → Transcript First (with Small Chat Icon):**
  - After uploading a video, land directly on the **Transcript + Key Frames** view (NOT a full-screen chat popup).
  - Display the **Transcript** alongside **AI-picked Key Frames** (clickable timestamps + visual images where the script needs visual context).
  - Place a **compact floating/docked Chat icon & slide-over drawer** on the Transcript page so the user can open a conversation about that video anytime without leaving the transcript.
- [x] **Unified Upload Experience:** Keep upload accessible from the top nav / Home page CTA and transition straight into the Transcript + Keyframes view once uploaded.

---

## 5. Fix All Broken Endpoints & Pages
- [x] **Wire `GET /transcript/{id}` on `r3oqxszyaj`:**
  - Connect `GET /transcript/{id}` to `get_lamda` and add CORS headers (`Access-Control-Allow-Origin: *`).
  - Also handle `transcribing` / `pending` status cleanly (return `202` or `{ status: "processing" }` instead of a raw 404).
- [x] **Add `GET /videos` endpoint:**
  - Return the user's/org's uploaded videos from `vidoraa-jobs` with presigned S3 thumbnail URLs so the Home page gallery loads real data.
- [x] **Fix History Page (`HistoryPage.jsx`) & `GET /sessions`:**
  - Wire `GET /sessions` on `gid01tdlmk` (add `@app.get("/sessions")` in `app.py` + API Gateway route) and replace hardcoded `SAMPLE_SESSIONS` in `HistoryPage.jsx` with real DynamoDB sessions.
  - Fix unused imports/warnings in `HistoryPage.jsx` and `DashboardPage.jsx`.

---

## 6. Verification & Auto-Deploy
- [x] Test end-to-end: Upload (multi-language) → Thumbnail & Keyframes → Home Page Gallery → Transcript + Keyframes view → Floating Chat Drawer (multimodal).
- [x] Run `npm run lint` and `npm run build` in `frontend/`.
- [x] Push to `main` on GitHub → verify AWS Amplify auto-deploys cleanly.
