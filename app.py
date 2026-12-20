"""Andaaz Se chatbot — single-file FastAPI app tying S3 transcripts, DynamoDB state, and AWS Bedrock together.

Run locally:
    source .venv/bin/activate
    export AWS_ACCESS_KEY_ID=...
    export AWS_SECRET_ACCESS_KEY=...
    export AWS_DEFAULT_REGION=ap-south-1
    uvicorn app:app --reload
"""

from __future__ import annotations

import base64
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from uuid import uuid4

import boto3
from botocore.exceptions import BotoCoreError, ClientError, NoCredentialsError
from fastapi import FastAPI, HTTPException, Response, status
from fastapi.responses import HTMLResponse
from mangum import Mangum
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage
from pydantic import BaseModel, Field


def _load_dotenv(env_path: Optional[Path] = None) -> None:
    """Load key=value pairs from .env into os.environ without overriding existing vars."""
    path = env_path or (Path(__file__).resolve().parent / ".env")
    if not path.is_file():
        return
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        if key:
            os.environ.setdefault(key, value)


_load_dotenv()

# ---------------------------------------------------------------------------
# Configuration (loaded from .env / environment variables)
# ---------------------------------------------------------------------------

AWS_REGION = os.getenv("AWS_REGION") or os.getenv("AWS_DEFAULT_REGION", "ap-south-1")
S3_BUCKET_NAME = os.getenv("S3_BUCKET_NAME", "vidoraa")
CHAT_TABLE_NAME = os.getenv("DYNAMODB_TABLE_NAME", "chat_table")
JOBS_TABLE_NAME = os.getenv("JOBS_TABLE_NAME", "vidoraa-jobs")

# LLM Provider: "gemini" (default) or "bedrock"
LLM_PROVIDER = os.getenv("LLM_PROVIDER", "gemini").strip().lower()

# Google Gemini
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or ""
GEMINI_MODEL_ID = os.getenv("GEMINI_MODEL_ID", "gemini-3.5-flash-lite")
LLM_MAX_TOKENS = int(os.getenv("LLM_MAX_TOKENS") or os.getenv("BEDROCK_MAX_TOKENS", "1024"))
LLM_TEMPERATURE = float(os.getenv("LLM_TEMPERATURE") or os.getenv("BEDROCK_TEMPERATURE", "0.7"))

# AWS Bedrock (optional fallback once enabled on the AWS account)
BEDROCK_MODEL_ID = os.getenv("BEDROCK_MODEL_ID", "anthropic.claude-haiku-5-5")
MAX_HISTORY_MESSAGES = int(os.getenv("MAX_HISTORY_MESSAGES", "20"))

SYSTEM_PROMPT = os.getenv(
    "SYSTEM_PROMPT",
    (
        "You are Andaaz Se, a warm and concise video assistant. "
        "Answer the user's questions accurately using the provided video transcript "
        "when available. If the transcript does not cover something, say so clearly."
    ),
)

# ---------------------------------------------------------------------------
# Lazy AWS clients (created on first use so importing app.py never fails)
# ---------------------------------------------------------------------------


def _s3_client() -> Any:
    return boto3.client("s3", region_name=AWS_REGION)


def _dynamodb_resource() -> Any:
    return boto3.resource("dynamodb", region_name=AWS_REGION)


def active_model_id() -> str:
    return GEMINI_MODEL_ID if LLM_PROVIDER == "gemini" else BEDROCK_MODEL_ID


def _gemini_llm(max_tokens: Optional[int] = None) -> Any:
    api_key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or GEMINI_API_KEY
    if not api_key:
        raise RuntimeError(
            "GEMINI_API_KEY is not set. Add GEMINI_API_KEY=your_key to .env or export it."
        )
    from langchain_google_genai import ChatGoogleGenerativeAI

    return ChatGoogleGenerativeAI(
        model=GEMINI_MODEL_ID,
        google_api_key=api_key,
        temperature=LLM_TEMPERATURE,
        max_output_tokens=max_tokens or LLM_MAX_TOKENS,
        transport="rest",
        timeout=25,
    )


def _bedrock_llm() -> Any:
    from langchain_aws import ChatBedrockConverse

    client = boto3.client("bedrock-runtime", region_name=AWS_REGION)
    return ChatBedrockConverse(
        model_id=BEDROCK_MODEL_ID,
        region_name=AWS_REGION,
        client=client,
        temperature=LLM_TEMPERATURE,
        max_tokens=LLM_MAX_TOKENS,
    )


def _get_llm(max_tokens: Optional[int] = None) -> Any:
    if LLM_PROVIDER == "gemini":
        return _gemini_llm(max_tokens=max_tokens)
    if LLM_PROVIDER == "bedrock":
        return _bedrock_llm()
    raise ValueError(f"Unsupported LLM_PROVIDER: '{LLM_PROVIDER}'. Use 'gemini' or 'bedrock'.")


# ---------------------------------------------------------------------------
# S3 transcript helpers
# ---------------------------------------------------------------------------


def _parse_s3_location(key_or_uri: str, default_bucket: str = S3_BUCKET_NAME) -> Tuple[str, str]:
    """Resolve either an s3://bucket/key URI or a plain object key."""
    if key_or_uri.startswith("s3://"):
        rest = key_or_uri[len("s3://") :]
        bucket, sep, key = rest.partition("/")
        if not bucket or not sep or not key:
            raise ValueError(f"Invalid S3 URI: {key_or_uri}")
        return bucket, key

    cleaned = key_or_uri.lstrip("/")
    if "/" not in cleaned and not cleaned.startswith("transcripts/"):
        cleaned = f"transcripts/{cleaned}"
    return default_bucket, cleaned


def _extract_transcript_text(payload: Any) -> str:
    """Extract plain transcript text from AWS Transcribe JSON (or simpler JSON shapes)."""
    if isinstance(payload, dict):
        # AWS Transcribe output format: {"results": {"transcripts": [{"transcript": "..."}]}}
        transcripts = payload.get("results", {}).get("transcripts")
        if isinstance(transcripts, list) and transcripts:
            texts = [str(t.get("transcript", "")).strip() for t in transcripts if isinstance(t, dict)]
            joined = "\n".join(t for t in texts if t)
            if joined:
                return joined

        for field in ("transcript", "text", "content"):
            if isinstance(payload.get(field), str) and payload[field].strip():
                return payload[field].strip()

    return json.dumps(payload, ensure_ascii=False)


def load_transcript_from_s3(transcript_key: str, bucket: str = S3_BUCKET_NAME) -> str:
    """Fetch a transcript JSON file from S3 and return its plain text."""
    resolved_bucket, resolved_key = _parse_s3_location(transcript_key, default_bucket=bucket)
    try:
        response = _s3_client().get_object(Bucket=resolved_bucket, Key=resolved_key)
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code")
        if code in ("NoSuchKey", "404"):
            raise FileNotFoundError(
                f"Transcript not found at s3://{resolved_bucket}/{resolved_key}"
            ) from exc
        raise

    raw_text = response["Body"].read().decode("utf-8")
    data = json.loads(raw_text)
    return _extract_transcript_text(data)


def get_transcript_uri_for_video(video_id: str) -> str:
    """Look up transcript_s3_uri for a video_id in DynamoDB (vidoraa-jobs)."""
    table = _dynamodb_resource().Table(JOBS_TABLE_NAME)
    item = table.get_item(Key={"video_id": video_id}).get("Item")
    if item and item.get("transcript_s3_uri"):
        return str(item["transcript_s3_uri"])
    return f"s3://{S3_BUCKET_NAME}/transcripts/{video_id}.json"


def _load_frame_images(video_id: str, max_frames: int = 5) -> List[Dict[str, Any]]:
    """Fetch keyframe JPEGs from S3 for a video_id and return base64-encoded payloads."""
    try:
        table = _dynamodb_resource().Table(JOBS_TABLE_NAME)
        item = table.get_item(Key={"video_id": video_id}).get("Item") or {}
    except Exception:
        return []

    raw_frames = item.get("frames") or []
    if not raw_frames:
        return []

    keyframes = [f for f in raw_frames if f.get("is_keyframe", True)]
    selected = (keyframes or raw_frames)[:max_frames]

    s3 = _s3_client()
    loaded: List[Dict[str, Any]] = []
    for f in selected:
        s3_key = f.get("s3_key")
        if not s3_key:
            continue
        try:
            obj = s3.get_object(Bucket=S3_BUCKET_NAME, Key=s3_key)
            raw_bytes = obj["Body"].read()
            loaded.append(
                {
                    "index": int(f.get("index", len(loaded))),
                    "timestamp_sec": str(f.get("timestamp_sec", "0")),
                    "caption": str(f.get("caption", "")),
                    "s3_key": s3_key,
                    "b64": base64.b64encode(raw_bytes).decode("ascii"),
                }
            )
        except Exception:
            continue
    return loaded


# ---------------------------------------------------------------------------
# DynamoDB chat state helpers (chat_table, partition key: session_id)
# ---------------------------------------------------------------------------


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_session(session_id: str) -> Optional[Dict[str, Any]]:
    """Retrieve a session item from chat_table."""
    table = _dynamodb_resource().Table(CHAT_TABLE_NAME)
    item = table.get_item(Key={"session_id": session_id}).get("Item")
    return dict(item) if item else None


def save_session(
    session_id: str,
    messages: List[Dict[str, str]],
    video_id: Optional[str] = None,
    transcript_source: Optional[str] = None,
) -> Dict[str, Any]:
    """Persist chat history and session metadata to chat_table."""
    trimmed = messages[-MAX_HISTORY_MESSAGES:] if MAX_HISTORY_MESSAGES > 0 else messages
    item: Dict[str, Any] = {
        "session_id": session_id,
        "messages": trimmed,
        "updated_at": _utc_now(),
    }
    if video_id:
        item["video_id"] = video_id
    if transcript_source:
        item["transcript_source"] = transcript_source

    table = _dynamodb_resource().Table(CHAT_TABLE_NAME)
    table.put_item(Item=item)
    return item


def delete_session(session_id: str) -> None:
    """Delete a session item from chat_table."""
    table = _dynamodb_resource().Table(CHAT_TABLE_NAME)
    table.delete_item(Key={"session_id": session_id})


def list_sessions(video_id: Optional[str] = None, limit: int = 40) -> List[Dict[str, Any]]:
    """List recent chat sessions from chat_table."""
    table = _dynamodb_resource().Table(CHAT_TABLE_NAME)
    items = table.scan().get("Items", [])
    if video_id:
        items = [i for i in items if i.get("video_id") == video_id]
    items.sort(key=lambda x: str(x.get("updated_at", "")), reverse=True)

    summaries: List[Dict[str, Any]] = []
    for item in items[:limit]:
        msgs = item.get("messages") or []
        first_user = next((m.get("content", "") for m in msgs if m.get("role") == "user"), "")
        preview = (first_user[:117] + "...") if len(first_user) > 120 else first_user
        summaries.append(
            {
                "session_id": item.get("session_id"),
                "video_id": item.get("video_id"),
                "updated_at": item.get("updated_at", ""),
                "turn_count": len(msgs) // 2,
                "preview": preview,
            }
        )
    return summaries


# ---------------------------------------------------------------------------
# LLM chat helper (Gemini by default, Bedrock optional)
# ---------------------------------------------------------------------------


def _extract_reply_text(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: List[str] = []
        for block in content:
            if isinstance(block, str):
                parts.append(block)
            elif isinstance(block, dict) and block.get("type") == "text":
                parts.append(str(block.get("text", "")))
        return "".join(parts)
    return str(content)


def ask_llm(
    user_message: str,
    transcript_text: Optional[str] = None,
    history: Optional[List[Dict[str, str]]] = None,
    frame_images: Optional[List[Dict[str, Any]]] = None,
) -> str:
    """Send transcript context, optional keyframe images, chat history, and user message to the active LLM."""
    system_content = SYSTEM_PROMPT
    if transcript_text:
        system_content = (
            f"{SYSTEM_PROMPT}\n\n"
            f"--- VIDEO TRANSCRIPT ---\n{transcript_text}\n--- END TRANSCRIPT ---"
        )
    if frame_images:
        frame_lines = [
            f"- Frame #{f['index']} at {f['timestamp_sec']}s"
            + (f": {f['caption']}" if f.get("caption") else "")
            for f in frame_images
        ]
        system_content += (
            "\n\n--- VIDEO KEYFRAMES (attached as images) ---\n"
            + "\n".join(frame_lines)
            + "\nUse these visual frames together with the transcript to answer questions about what appears on screen."
        )

    lc_messages: List[BaseMessage] = [SystemMessage(content=system_content)]
    for turn in history or []:
        role = turn.get("role")
        content = str(turn.get("content", ""))
        if not content:
            continue
        if role == "user":
            lc_messages.append(HumanMessage(content=content))
        elif role == "assistant":
            lc_messages.append(AIMessage(content=content))

    if frame_images:
        content_blocks: List[Dict[str, Any]] = [{"type": "text", "text": user_message}]
        for f in frame_images:
            content_blocks.append(
                {
                    "type": "image_url",
                    "image_url": {"url": f"data:image/jpeg;base64,{f['b64']}"},
                }
            )
        lc_messages.append(HumanMessage(content=content_blocks))
    else:
        lc_messages.append(HumanMessage(content=user_message))

    response = _get_llm().invoke(lc_messages)
    return _extract_reply_text(response.content)


# Backwards-compatible alias
ask_bedrock = ask_llm


def analyze_video_frames(video_id: str) -> Dict[str, Any]:
    """Use multimodal Gemini to pick the most informative keyframes and generate captions."""
    table = _dynamodb_resource().Table(JOBS_TABLE_NAME)
    item = table.get_item(Key={"video_id": video_id}).get("Item")
    if not item:
        raise FileNotFoundError(f"Video '{video_id}' not found.")

    raw_frames = item.get("frames") or []
    if not raw_frames:
        return {"video_id": video_id, "frames": [], "analyzed": False}

    frame_images = _load_frame_images(video_id, max_frames=8)
    if not frame_images:
        return {"video_id": video_id, "frames": raw_frames, "analyzed": False}

    transcript_text: Optional[str] = None
    try:
        uri = get_transcript_uri_for_video(video_id)
        transcript_text = load_transcript_from_s3(uri)[:3000]
    except Exception:
        transcript_text = None

    frame_desc = "\n".join(
        f"- index={f['index']}, timestamp_sec={f['timestamp_sec']}" for f in frame_images
    )
    prompt = (
        "You are analyzing video frames to help viewers understand unclear or visual steps.\n"
        f"Frames provided in order:\n{frame_desc}\n\n"
        + (f"Transcript excerpt:\n{transcript_text}\n\n" if transcript_text else "")
        + "Return ONLY a valid JSON array (no markdown fences) with one object per frame:\n"
        '[{"index": 0, "is_keyframe": true, "caption": "Short 1-sentence visual description"}]\n'
        "Set is_keyframe=true for the 3-5 most informative/visually distinct frames, and false for redundant ones."
    )

    content_blocks: List[Dict[str, Any]] = [{"type": "text", "text": prompt}]
    for f in frame_images:
        content_blocks.append(
            {
                "type": "image_url",
                "image_url": {"url": f"data:image/jpeg;base64,{f['b64']}"},
            }
        )

    response = _get_llm().invoke([HumanMessage(content=content_blocks)])
    raw_reply = _extract_reply_text(response.content).strip()
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw_reply, flags=re.IGNORECASE | re.DOTALL).strip()

    parsed_by_idx: Dict[int, Dict[str, Any]] = {}
    try:
        arr = json.loads(cleaned)
        if isinstance(arr, list):
            for entry in arr:
                if isinstance(entry, dict) and "index" in entry:
                    parsed_by_idx[int(entry["index"])] = entry
    except Exception:
        pass

    updated_frames: List[Dict[str, Any]] = []
    for f in raw_frames:
        idx = int(f.get("index", len(updated_frames)))
        ai_info = parsed_by_idx.get(idx, {})
        updated_frames.append(
            {
                "index": idx,
                "timestamp_sec": str(f.get("timestamp_sec", "0")),
                "s3_key": f.get("s3_key", ""),
                "caption": str(ai_info.get("caption") or f.get("caption") or ""),
                "is_keyframe": bool(ai_info["is_keyframe"]) if "is_keyframe" in ai_info else True,
            }
        )

    table.update_item(
        Key={"video_id": video_id},
        UpdateExpression="SET frames = :f",
        ExpressionAttributeValues={":f": updated_frames},
    )
    return {"video_id": video_id, "frames": updated_frames, "analyzed": True}


def generate_beginner_guide(video_id: str, force: bool = False) -> Dict[str, Any]:
    """Transform a video transcript + frame captions into a beginner-friendly step-by-step guide."""
    table = _dynamodb_resource().Table(JOBS_TABLE_NAME)
    item = table.get_item(Key={"video_id": video_id}).get("Item") or {}
    cached_guide = item.get("ai_guide")
    if (
        not force
        and isinstance(cached_guide, dict)
        and cached_guide.get("steps")
        and not str(cached_guide.get("overview", "")).lstrip().startswith("{")
    ):
        return {"video_id": video_id, "guide": cached_guide, "cached": True}

    transcript_uri = item.get("transcript_s3_uri") or get_transcript_uri_for_video(video_id)
    transcript_text = load_transcript_from_s3(transcript_uri)

    frames = item.get("frames") or []
    frame_notes = "\n".join(
        f"- [{f.get('timestamp_sec', '0')}s] {f.get('caption', '')}"
        for f in frames
        if f.get("caption")
    )

    prompt = (
        "You are a patient, friendly teacher creating a step-by-step guide from a video transcript "
        "for a complete beginner who has NEVER done this before (for example, someone who has never cooked "
        "this dish or performed this task).\n\n"
        "Rewrite the transcript into clear, jargon-free, actionable steps. Explain any assumed techniques simply.\n\n"
        f"--- TRANSCRIPT ---\n{transcript_text[:8000]}\n--- END TRANSCRIPT ---\n"
        + (f"\n--- VISUAL FRAME NOTES ---\n{frame_notes}\n" if frame_notes else "")
        + "\nReturn ONLY valid JSON (no markdown fences) with this exact structure (keep steps concise, 5-10 steps max):\n"
        '{\n'
        '  "title": "Friendly title for what you will make or learn",\n'
        '  "overview": "1-2 sentence beginner-friendly summary",\n'
        '  "prerequisites": ["Item / ingredient 1 with quantity or note", "Item 2"],\n'
        '  "steps": [\n'
        '    {"step_number": 1, "title": "Short step title", "instruction": "Clear beginner explanation", "tip": "Optional helpful tip or why this matters"}\n'
        '  ],\n'
        '  "beginner_tips": ["Key mistake to avoid or helpful reminder"]\n'
        '}'
    )

    response = _get_llm(max_tokens=max(LLM_MAX_TOKENS, 2800)).invoke([HumanMessage(content=prompt)])
    raw_reply = _extract_reply_text(response.content).strip()
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw_reply, flags=re.IGNORECASE | re.DOTALL).strip()
    if not cleaned.startswith("{") and "{" in cleaned and "}" in cleaned:
        cleaned = cleaned[cleaned.find("{") : cleaned.rfind("}") + 1]

    try:
        guide = json.loads(cleaned)
        if not isinstance(guide, dict) or not guide.get("steps"):
            raise ValueError("Guide JSON missing steps")
    except Exception:
        guide = {
            "title": item.get("filename", "Beginner Guide"),
            "overview": "Could not parse structured steps cleanly. Please click Regenerate.",
            "prerequisites": [],
            "steps": [{"step_number": 1, "title": "Summary", "instruction": raw_reply[:1500], "tip": ""}],
            "beginner_tips": [],
        }

    if item and guide.get("steps"):
        table.update_item(
            Key={"video_id": video_id},
            UpdateExpression="SET ai_guide = :g",
            ExpressionAttributeValues={":g": guide},
        )
    return {"video_id": video_id, "guide": guide, "cached": False}


# ---------------------------------------------------------------------------
# Main orchestrator: ties S3 transcript + DynamoDB state + Bedrock together
# ---------------------------------------------------------------------------


def chat_with_video(
    message: str,
    session_id: Optional[str] = None,
    video_id: Optional[str] = None,
    transcript_key: Optional[str] = None,
) -> Dict[str, Any]:
    """Handle one chat turn using S3 transcript context, keyframes, DynamoDB history, and Gemini."""
    resolved_session_id = session_id or str(uuid4())
    existing = get_session(resolved_session_id) or {}
    history: List[Dict[str, str]] = list(existing.get("messages", []))

    resolved_video_id = video_id or existing.get("video_id")
    transcript_source = transcript_key or existing.get("transcript_source")
    if not transcript_source and resolved_video_id:
        transcript_source = get_transcript_uri_for_video(resolved_video_id)

    frame_images = _load_frame_images(resolved_video_id) if resolved_video_id else []

    transcript_text: Optional[str] = None
    if transcript_source:
        try:
            transcript_text = load_transcript_from_s3(transcript_source)
        except FileNotFoundError:
            if not frame_images:
                raise

    reply = ask_llm(
        user_message=message,
        transcript_text=transcript_text,
        history=history,
        frame_images=frame_images,
    )

    now = _utc_now()
    history.append({"role": "user", "content": message, "timestamp": now})
    history.append({"role": "assistant", "content": reply, "timestamp": now})

    saved = save_session(
        session_id=resolved_session_id,
        messages=history,
        video_id=resolved_video_id,
        transcript_source=transcript_source,
    )

    return {
        "session_id": resolved_session_id,
        "reply": reply,
        "provider": LLM_PROVIDER,
        "model_id": active_model_id(),
        "video_id": resolved_video_id,
        "transcript_source": transcript_source,
        "turn_count": len(saved.get("messages", [])) // 2,
    }


# ---------------------------------------------------------------------------
# FastAPI app & routes
# ---------------------------------------------------------------------------


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1)
    session_id: Optional[str] = None
    video_id: Optional[str] = None
    transcript_key: Optional[str] = None


class ChatResponse(BaseModel):
    session_id: str
    reply: str
    provider: str
    model_id: str
    video_id: Optional[str] = None
    transcript_source: Optional[str] = None
    turn_count: int


from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="Andaaz Se Chatbot API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

_CHAT_UI_HTML = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Andaaz Se Chatbot</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #0f1115; color: #e8eaed; display: flex; flex-direction: column; height: 100vh; }
    header { padding: 14px 20px; background: #161920; border-bottom: 1px solid #262b36; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
    header h1 { margin: 0; font-size: 18px; }
    .meta { font-size: 12px; color: #9aa0a6; display: flex; align-items: center; gap: 12px; }
    .meta a { color: #8ab4f8; text-decoration: none; }
    .controls { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; padding: 10px 20px; background: #13161c; border-bottom: 1px solid #262b36; font-size: 13px; }
    .controls input { background: #1d212b; border: 1px solid #303645; color: #e8eaed; padding: 6px 10px; border-radius: 6px; width: 210px; }
    .controls button { background: #2a303d; border: 1px solid #384052; color: #e8eaed; padding: 6px 12px; border-radius: 6px; cursor: pointer; }
    #messages { flex: 1; overflow-y: auto; padding: 20px; display: flex; flex-direction: column; gap: 12px; max-width: 860px; width: 100%; margin: 0 auto; }
    .msg { padding: 10px 14px; border-radius: 10px; max-width: 80%; line-height: 1.5; white-space: pre-wrap; font-size: 14px; }
    .user { align-self: flex-end; background: #2b5278; }
    .assistant { align-self: flex-start; background: #1d212b; border: 1px solid #2b3140; }
    .error { align-self: center; background: #4a2020; border: 1px solid #7d3333; font-size: 13px; }
    form { display: flex; gap: 10px; padding: 14px 20px; background: #161920; border-top: 1px solid #262b36; }
    form input { flex: 1; background: #1d212b; border: 1px solid #303645; color: #e8eaed; padding: 10px 14px; border-radius: 8px; font-size: 14px; }
    form button { background: #4f8cff; color: #fff; border: none; padding: 10px 18px; border-radius: 8px; font-weight: 600; cursor: pointer; }
    form button:disabled { opacity: 0.5; cursor: not-allowed; }
  </style>
</head>
<body>
  <header>
    <h1>Andaaz Se Chatbot</h1>
    <div class="meta">
      <span id="status">Loading…</span>
      <a href="/docs" target="_blank">API Docs</a>
      <a href="/health" target="_blank">Health</a>
    </div>
  </header>
  <div class="controls">
    <label>Video ID: <input id="videoId" value="vid_ea6dc894fd18" placeholder="e.g. vid_ea6dc894fd18" /></label>
    <span id="sessionLabel" class="meta">Session: new</span>
    <button type="button" id="newChat">New Chat</button>
  </div>
  <div id="messages"></div>
  <form id="chatForm">
    <input id="messageInput" placeholder="Ask anything about the video…" autocomplete="off" required />
    <button type="submit" id="sendBtn">Send</button>
  </form>
  <script>
    let sessionId = null;
    const messagesEl = document.getElementById("messages");
    const videoIdEl = document.getElementById("videoId");
    const sessionLabel = document.getElementById("sessionLabel");
    const inputEl = document.getElementById("messageInput");
    const sendBtn = document.getElementById("sendBtn");

    function addMsg(role, text) {
      const div = document.createElement("div");
      div.className = "msg " + role;
      div.textContent = text;
      messagesEl.appendChild(div);
      messagesEl.scrollTop = messagesEl.scrollHeight;
      return div;
    }

    fetch("/health").then(r => r.json()).then(d => {
      document.getElementById("status").textContent = `${d.llm_provider} · ${d.model_id}`;
    }).catch(() => {
      document.getElementById("status").textContent = "Offline";
    });

    document.getElementById("newChat").onclick = () => {
      sessionId = null;
      sessionLabel.textContent = "Session: new";
      messagesEl.innerHTML = "";
    };

    document.getElementById("chatForm").onsubmit = async (e) => {
      e.preventDefault();
      const message = inputEl.value.trim();
      if (!message) return;
      inputEl.value = "";
      addMsg("user", message);
      const pending = addMsg("assistant", "Thinking…");
      sendBtn.disabled = true;
      try {
        const body = { message };
        if (sessionId) body.session_id = sessionId;
        const vid = videoIdEl.value.trim();
        if (vid) body.video_id = vid;
        const res = await fetch("/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || "Request failed");
        sessionId = data.session_id;
        sessionLabel.textContent = "Session: " + sessionId.slice(0, 8);
        pending.textContent = data.reply;
      } catch (err) {
        pending.className = "msg error";
        pending.textContent = "Error: " + err.message;
      } finally {
        sendBtn.disabled = false;
        inputEl.focus();
      }
    };
  </script>
</body>
</html>
"""


@app.get("/", response_class=HTMLResponse)
def root() -> str:
    return _CHAT_UI_HTML


@app.get("/favicon.ico", include_in_schema=False)
def favicon() -> Response:
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.get("/health")
def health() -> Dict[str, str]:
    return {
        "status": "ok",
        "region": AWS_REGION,
        "s3_bucket": S3_BUCKET_NAME,
        "chat_table": CHAT_TABLE_NAME,
        "llm_provider": LLM_PROVIDER,
        "model_id": active_model_id(),
    }


@app.post("/chat", response_model=ChatResponse)
def chat_endpoint(payload: ChatRequest) -> ChatResponse:
    try:
        result = chat_with_video(
            message=payload.message,
            session_id=payload.session_id,
            video_id=payload.video_id,
            transcript_key=payload.transcript_key,
        )
        return ChatResponse(**result)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except NoCredentialsError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AWS credentials are not configured.",
        ) from exc
    except (ClientError, BotoCoreError) as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"AWS error: {exc}",
        ) from exc


@app.get("/chat/{session_id}")
def get_chat_endpoint(session_id: str) -> Dict[str, Any]:
    session = get_session(session_id)
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Session '{session_id}' not found.",
        )
    return session


@app.delete("/chat/{session_id}")
def delete_chat_endpoint(session_id: str) -> Dict[str, Any]:
    delete_session(session_id)
    return {"session_id": session_id, "deleted": True}


@app.get("/sessions")
def list_sessions_endpoint(video_id: Optional[str] = None) -> Dict[str, Any]:
    try:
        return {"sessions": list_sessions(video_id=video_id)}
    except (ClientError, BotoCoreError) as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"AWS error: {exc}",
        ) from exc


@app.post("/videos/{video_id}/analyze-frames")
def analyze_frames_endpoint(video_id: str) -> Dict[str, Any]:
    try:
        return analyze_video_frames(video_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except (ClientError, BotoCoreError) as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"AWS error: {exc}",
        ) from exc


@app.post("/videos/{video_id}/guide")
def beginner_guide_endpoint(video_id: str, force: bool = False) -> Dict[str, Any]:
    try:
        return generate_beginner_guide(video_id, force=force)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except (ClientError, BotoCoreError) as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"AWS error: {exc}",
        ) from exc


# AWS Lambda handler (configure Lambda handler as "app.handler")
handler = Mangum(app, lifespan="off", api_gateway_base_path="/default")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app:app", host="0.0.0.0", port=8000, reload=True)
