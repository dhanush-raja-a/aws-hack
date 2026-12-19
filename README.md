# ❄️ Vidoraa — AI-Powered Video Intelligence

> Upload a video → auto-transcribe it → chat with an AI that has read every word.
> Built on AWS Lambda · S3 · DynamoDB · Amazon Transcribe · API Gateway · Google Gemini.

---

## Table of Contents

1. [What it does](#what-it-does)
2. [Architecture](#architecture)
3. [Project structure](#project-structure)
4. [AWS resources](#aws-resources)
5. [Local development](#local-development)
6. [Environment variables](#environment-variables)
7. [Lambda functions](#lambda-functions)
8. [Frontend (React)](#frontend-react)
9. [Authentication & MFA](#authentication--mfa)
10. [Deploy to AWS](#deploy-to-aws)
11. [API reference](#api-reference)

---

## What it does

| Step | What happens |
|------|-------------|
| **Upload** | User picks a video file. The frontend calls the Upload Lambda to get a presigned S3 URL, then PUTs the file directly to `s3://vidoraa/`. |
| **Transcribe** | An S3 event notification triggers the Transcribe Lambda, which calls Amazon Transcribe. The transcript JSON lands at `s3://vidoraa/transcripts/{video_id}.json`. |
| **Chat** | The Chatbot Lambda fetches the transcript from S3, appends it as context, and calls Google Gemini (or Bedrock). The full conversation is persisted in DynamoDB `chat_table`. |
| **History** | Past sessions are stored in DynamoDB and browsable in the frontend. |

---

## Architecture

```
Browser (React SPA)
        │
        ├── POST /upload  ──► Upload Lambda ──► S3 presigned URL
        │                        └── DynamoDB vidoraa-jobs (status: pending_upload)
        │
        │   User PUTs file directly to S3
        │
        │   S3 Event Notification
        │        └──► Transcribe Lambda ──► Amazon Transcribe
        │                                       └── writes JSON → S3 transcripts/
        │                                       └── DynamoDB vidoraa-jobs (status: uploaded)
        │
        ├── POST /chat    ──► Chatbot Lambda
        │                        ├── reads transcript from S3
        │                        ├── loads session history from DynamoDB chat_table
        │                        ├── calls Gemini (or Bedrock)
        │                        └── saves updated history to DynamoDB
        │
        ├── GET  /transcript/{id} ──► Transcript Lambda ──► S3 JSON
        │
        └── Cognito User Pool (MFA) ──► JWT → Bearer token on every API call
```

**Region:** `ap-south-1` (Mumbai)

---

## Project structure

```
.
├── app.py                        # FastAPI chatbot (local dev + original Lambda via Mangum)
├── requirements.txt              # Local dev dependencies
├── requirements-lambda.txt       # Lambda-only pip packages
├── build_lambda.sh               # Builds lambda_package.zip from requirements-lambda.txt
│
├── lambda_chatbot/
│   └── lambda_function.py        # ★ New standalone chatbot Lambda (no FastAPI needed)
│
├── frontend/                     # React + Vite app
│   ├── index.html
│   ├── vite.config.js
│   ├── .env.example              # Copy → .env, fill VITE_COGNITO_CLIENT_ID
│   └── src/
│       ├── main.jsx              # Entry point — BrowserRouter + App
│       ├── App.jsx               # Route guard: Auth vs Protected layout
│       ├── index.css             # Global design tokens (Christmas / winter theme)
│       ├── App.css
│       ├── lib/
│       │   ├── api.js            # All fetch calls: chatbot API, Vidoraa API, Cognito REST
│       │   ├── auth.js           # localStorage token helpers
│       │   └── config.js        # Runtime constants (Cognito client ID, demo mode flag)
│       ├── hooks/
│       │   └── useAuth.js        # Full auth state machine (login → MFA → loggedIn)
│       ├── components/
│       │   ├── Snow.jsx          # Canvas snowfall animation
│       │   ├── Navbar.jsx        # Sticky nav with active-link highlighting
│       │   └── Toast.jsx         # Context-based toast notification system
│       └── pages/
│           ├── AuthPage.jsx      # Login · Sign-up · MFA · Email confirm
│           ├── DashboardPage.jsx # Hero, feature cards, infrastructure status
│           ├── UploadPage.jsx    # Drag-and-drop upload with S3 progress bar
│           ├── ChatPage.jsx      # Real-time chat with typing indicator
│           ├── TranscriptPage.jsx# Plain / word-timestamp / raw JSON viewer
│           └── HistoryPage.jsx   # Expandable session list with delete
│
├── deploy/
│   ├── deploy_frontend.sh        # Build React → S3 static site (+ CloudFront invalidation)
│   └── deploy_chatbot_lambda.sh  # Package + create/update Lambda function
│
├── .env                          # Local secrets (git-ignored)
├── .env.example                  # Safe template to commit
├── .gitignore
└── README.md                     ← you are here
```

---

## AWS resources

| Resource | Name / ID | Purpose |
|----------|-----------|---------|
| S3 Bucket | `vidoraa` | Video storage + transcript JSON |
| DynamoDB Table | `vidoraa-jobs` | Video upload & transcription status |
| DynamoDB Table | `chat_table` | Chat session history |
| Lambda | Chatbot (via `app.py` / `lambda_chatbot/`) | Chat API |
| Lambda | Upload | Presigned URL generation |
| Lambda | Transcribe trigger | S3 → Amazon Transcribe |
| Lambda | Transcript reader | Fetch transcript JSON |
| API Gateway (HTTP) | `gid01tdlmk` · stage `default` | Chatbot endpoints |
| API Gateway (HTTP) | `r3oqxszyaj` · stage `$default` | Upload + transcript endpoints |
| Cognito User Pool | *(create — see Deploy section)* | User accounts + MFA |
| S3 Bucket | `vidoraa-frontend` *(create)* | React static site hosting |
| CloudFront | *(optional)* | HTTPS + CDN for the frontend |

---

## Local development

### Backend (FastAPI)

```bash
# 1. Activate virtualenv
source .venv/bin/activate

# 2. Install deps
pip install -r requirements.txt

# 3. Set environment variables
cp .env.example .env
# Edit .env — fill in AWS credentials and GEMINI_API_KEY

# 4. Run
uvicorn app:app --reload
# → http://localhost:8000  (chat UI)
# → http://localhost:8000/docs  (Swagger)
```

### Frontend (React)

```bash
cd frontend

# 1. Install
npm install

# 2. Set env
cp .env.example .env
# Leave VITE_COGNITO_CLIENT_ID blank → runs in demo mode

# 3. Dev server
npm run dev
# → http://localhost:5173
```

**Demo mode** (when `VITE_COGNITO_CLIENT_ID` is blank):
- Login accepts any username/password.
- MFA step shows but code `123456` always passes.
- API calls go out without a Bearer token (the Lambda has `REQUIRE_AUTH=false`).

---

## Environment variables

### Backend `.env`

| Variable | Default | Description |
|----------|---------|-------------|
| `AWS_ACCESS_KEY_ID` | — | AWS credential |
| `AWS_SECRET_ACCESS_KEY` | — | AWS credential |
| `AWS_DEFAULT_REGION` | `ap-south-1` | AWS region |
| `LLM_PROVIDER` | `gemini` | `gemini` or `bedrock` |
| `GEMINI_API_KEY` | — | From [aistudio.google.com](https://aistudio.google.com/apikey) |
| `GEMINI_MODEL_ID` | `gemini-3.5-flash-lite` | Gemini model name |
| `BEDROCK_MODEL_ID` | `anthropic.claude-haiku-5-5` | Bedrock model ID |
| `DYNAMODB_TABLE_NAME` | `chat_table` | Chat sessions table |
| `JOBS_TABLE_NAME` | `vidoraa-jobs` | Video jobs table |
| `S3_BUCKET_NAME` | `vidoraa` | S3 bucket |
| `MAX_HISTORY_MESSAGES` | `20` | Max turns kept per session |

### Frontend `frontend/.env`

| Variable | Default | Description |
|----------|---------|-------------|
| `VITE_COGNITO_CLIENT_ID` | *(blank = demo mode)* | Cognito App Client ID |

### Lambda environment variables (set in Console or via deploy script)

Same as backend above, plus:

| Variable | Default | Description |
|----------|---------|-------------|
| `COGNITO_USER_POOL_ID` | — | Cognito pool for JWT verification |
| `COGNITO_CLIENT_ID` | — | Cognito App Client ID |
| `REQUIRE_AUTH` | `false` | Set `true` to enforce Bearer token |

---

## Lambda functions

### 1. Chatbot Lambda — `lambda_chatbot/lambda_function.py`

The new standalone chatbot. No FastAPI, no Mangum — pure `lambda_handler`. Smaller cold-start, easier to wire directly to API Gateway HTTP API.

**Routes it handles:**

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/health` | Liveness check — always public |
| `POST` | `/chat` | Send a message, get a reply |
| `GET` | `/chat/{session_id}` | Fetch session history |
| `DELETE` | `/chat/{session_id}` | Delete a session |
| `GET` | `/sessions` | List sessions for the authenticated user |
| `OPTIONS` | `*` | CORS preflight |

**Request body for `POST /chat`:**

```json
{
  "message": "What ingredients are used?",
  "session_id": "optional-existing-session-uuid",
  "video_id": "vid_ea6dc894fd18",
  "transcript_key": "optional-override-s3-key"
}
```

**Response:**

```json
{
  "session_id": "uuid",
  "reply": "The video mentions flour, sugar, and butter…",
  "provider": "gemini",
  "model_id": "gemini-2.0-flash-lite",
  "video_id": "vid_ea6dc894fd18",
  "transcript_source": "s3://vidoraa/transcripts/vid_ea6dc894fd18.json",
  "turn_count": 3
}
```

### 2. Upload Lambda — inline in existing API

Generates a presigned S3 PUT URL and creates a `vidoraa-jobs` record. See the code at the top of the original conversation.

### 3. Transcribe Lambda — inline in existing API

Triggered by S3 `ObjectCreated` events on the `vidoraa` bucket. Skips `transcripts/` prefix, starts an Amazon Transcribe job, writes output back to `transcripts/{video_id}.json`.

### 4. Transcript Reader Lambda — inline in existing API

Reads `GET /transcript/{id}` — fetches the DynamoDB record to get the S3 URI, then streams the JSON back to the client.

---

## Frontend (React)

Built with **Vite + React 18**. No CSS framework — all styles use custom properties defined in `index.css`.

### Pages

| Route | Component | What it does |
|-------|-----------|-------------|
| `/` | `AuthPage` | Login, sign-up, MFA, email confirm |
| `/dashboard` | `DashboardPage` | Overview, API health, feature navigation |
| `/upload` | `UploadPage` | Drag-and-drop video upload with S3 progress |
| `/chat` | `ChatPage` | Full chat UI — bubbles, typing indicator, session management |
| `/transcript` | `TranscriptPage` | Plain text / word-timestamp / raw JSON viewer |
| `/history` | `HistoryPage` | Expandable session list, delete, re-open in chat |

### Key components

- **`Snow.jsx`** — Canvas-based snowfall animation, runs at 60fps via `requestAnimationFrame`. Particle count scales with viewport area, capped at 120.
- **`Navbar.jsx`** — Sticky glassmorphism nav. Active route highlighted. Fully responsive.
- **`Toast.jsx`** — React Context toast system. Call `useToast().success/error/info(msg)` from any component.

### Design system (Christmas / Winter theme)

All tokens are CSS custom properties in `index.css`:

```
--midnight   #0b1120   background
--night      #0f1a2e   darker panels
--panel      #1c2b42   cards
--frost      #8fb4f4   accent blue
--sky        #4a90d9   primary action blue
--gold       #f0c040   Christmas gold
--holly-red  #c0392b   Christmas red
--pine       #1e6b40   Christmas green
--snow       #f0f4ff   white text
```

---

## Authentication & MFA

Authentication goes through **AWS Cognito** using plain `fetch` to the Cognito REST endpoints — no Amplify SDK required.

### Flow

```
Sign up  → cognitoSignUp()  → Cognito sends email code
              ↓
         → cognitoConfirmSignUp()  → account activated
              ↓
Login    → cognitoLogin() [USER_PASSWORD_AUTH]
              ↓
         ← ChallengeName: SOFTWARE_TOKEN_MFA
              ↓
         → cognitoMfaChallenge() [TOTP code]
              ↓
         ← AuthenticationResult { IdToken, AccessToken, RefreshToken }
              ↓
         → stored in localStorage → sent as Bearer token on every API call
```

### Setting up Cognito (one-time, AWS Console)

1. **Cognito → User Pools → Create user pool**
   - Sign-in: username + email
   - MFA: Optional TOTP (authenticator app)
   - App client: Enable `USER_PASSWORD_AUTH`; no client secret
2. Copy the **Pool ID** (`ap-south-1_XXXXXX`) and **App Client ID**.
3. Set `VITE_COGNITO_CLIENT_ID=<App Client ID>` in `frontend/.env`.
4. Set `COGNITO_USER_POOL_ID` and `REQUIRE_AUTH=true` in the Lambda environment.

---

## Deploy to AWS

### Step 1 — Deploy the Chatbot Lambda

```bash
export LAMBDA_ROLE_ARN=arn:aws:iam::520519513578:role/vidoraa-lambda-role
export GEMINI_API_KEY=<your-key>

chmod +x deploy/deploy_chatbot_lambda.sh
./deploy/deploy_chatbot_lambda.sh
```

The script:
- Installs `boto3` into a Linux-compatible package.
- Creates (or updates) the Lambda function.
- Sets all environment variables automatically.

Then wire it in API Gateway:
- Go to `chatbot-API` → **Routes** → Add `POST /chat`, `GET /chat/{id}`, `DELETE /chat/{id}`.
- Each route → **Integration** → Lambda → `vidoraa-chatbot`.
- Redeploy the `default` stage.

### Step 2 — Deploy the React Frontend

```bash
export VITE_COGNITO_CLIENT_ID=<your-cognito-app-client-id>  # or leave blank for demo
export FRONTEND_BUCKET=vidoraa-frontend

chmod +x deploy/deploy_frontend.sh
./deploy/deploy_frontend.sh
```

The script:
- Runs `npm run build`.
- Creates the S3 bucket with static website hosting if it doesn't exist.
- Syncs `frontend/dist/` to S3 with correct cache headers.
- Optionally invalidates CloudFront (set `CLOUDFRONT_DIST_ID`).

**Output URL:**
```
http://vidoraa-frontend.s3-website.ap-south-1.amazonaws.com
```

For HTTPS, create a CloudFront distribution pointed at the S3 bucket.

### Step 3 — (Optional) IAM Role

The Lambda execution role needs these permissions:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": ["s3:GetObject"], "Resource": "arn:aws:s3:::vidoraa/*" },
    { "Effect": "Allow", "Action": ["dynamodb:GetItem","dynamodb:PutItem","dynamodb:UpdateItem","dynamodb:DeleteItem","dynamodb:Scan"],
      "Resource": ["arn:aws:dynamodb:ap-south-1:520519513578:table/chat_table",
                   "arn:aws:dynamodb:ap-south-1:520519513578:table/vidoraa-jobs"] },
    { "Effect": "Allow", "Action": ["logs:CreateLogGroup","logs:CreateLogStream","logs:PutLogEvents"],
      "Resource": "arn:aws:logs:*:*:*" }
  ]
}
```

---

## API reference

### Chatbot API — `https://gid01tdlmk.execute-api.ap-south-1.amazonaws.com/default`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `GET` | `/health` | None | Liveness + config check |
| `POST` | `/chat` | Bearer (optional) | Send message, get AI reply |
| `GET` | `/chat/{session_id}` | Bearer (optional) | Fetch session history |
| `DELETE` | `/chat/{session_id}` | Bearer (optional) | Delete session |

### Vidoraa API — `https://r3oqxszyaj.execute-api.ap-south-1.amazonaws.com`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `POST` | `/upload` | None | Get S3 presigned upload URL |
| `GET` | `/transcript/{video_id}` | None | Fetch transcript JSON from S3 |

---

## Tech stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18, Vite, React Router v6, Lucide React |
| Backend (local dev) | FastAPI, Mangum, Uvicorn |
| Backend (Lambda) | Python 3.12, boto3 |
| AI / LLM | Google Gemini (via REST) · AWS Bedrock (optional) |
| Storage | Amazon S3 |
| Database | Amazon DynamoDB |
| Transcription | Amazon Transcribe |
| Auth | AWS Cognito (TOTP MFA) |
| API | AWS API Gateway (HTTP API, v2) |
| Hosting | S3 static website + CloudFront |

---

*AWS Hackathon 2026 · ap-south-1 · Account 520519513578*
