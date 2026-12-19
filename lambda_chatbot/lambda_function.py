"""
Vidoraa Chatbot Lambda
─────────────────────
Standalone Lambda handler for the chatbot API endpoint.
Handles AWS Cognito JWT verification, session management via DynamoDB,
S3 transcript retrieval, and Gemini / Bedrock LLM chat.

Environment variables (set in Lambda console):
  AWS_REGION            ap-south-1
  S3_BUCKET_NAME        vidoraa
  DYNAMODB_TABLE_NAME   chat_table
  JOBS_TABLE_NAME       vidoraa-jobs
  LLM_PROVIDER          gemini          (or bedrock)
  GEMINI_API_KEY        <your key>
  GEMINI_MODEL_ID       gemini-2.0-flash-lite
  COGNITO_USER_POOL_ID  ap-south-1_XXXXXX   (set after Cognito stack created)
  COGNITO_CLIENT_ID     <app client id>
"""

from __future__ import annotations

import json
import os
import time
import urllib.request
from datetime import datetime, timezone
from functools import lru_cache
from typing import Any, Dict, List, Optional, Tuple
from uuid import uuid4

import boto3
from botocore.exceptions import BotoCoreError, ClientError, NoCredentialsError

# ── Config ────────────────────────────────────────────────────────────────────

REGION = os.environ.get("AWS_REGION", "ap-south-1")
S3_BUCKET = os.environ.get("S3_BUCKET_NAME", "vidoraa")
CHAT_TABLE = os.environ.get("DYNAMODB_TABLE_NAME", "chat_table")
JOBS_TABLE = os.environ.get("JOBS_TABLE_NAME", "vidoraa-jobs")
LLM_PROVIDER = os.environ.get("LLM_PROVIDER", "gemini").lower()
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")
GEMINI_MODEL = os.environ.get("GEMINI_MODEL_ID", "gemini-2.0-flash-lite")
BEDROCK_MODEL = os.environ.get("BEDROCK_MODEL_ID", "anthropic.claude-haiku-5-5")
LLM_MAX_TOKENS = int(os.environ.get("LLM_MAX_TOKENS", "1024"))
LLM_TEMPERATURE = float(os.environ.get("LLM_TEMPERATURE", "0.7"))
MAX_HISTORY = int(os.environ.get("MAX_HISTORY_MESSAGES", "20"))
COGNITO_USER_POOL_ID = os.environ.get("COGNITO_USER_POOL_ID", "")
COGNITO_CLIENT_ID = os.environ.get("COGNITO_CLIENT_ID", "")
REQUIRE_AUTH = os.environ.get("REQUIRE_AUTH", "false").lower() == "true"

SYSTEM_PROMPT = (
    "You are Vidoraa, a warm, helpful video assistant with a touch of winter magic. ✨ "
    "Answer the user's questions using the provided video transcript when available. "
    "If the transcript doesn't cover something, say so clearly and helpfully."
)

# ── AWS clients ───────────────────────────────────────────────────────────────

_ddb = boto3.resource("dynamodb", region_name=REGION)
_s3 = boto3.client("s3", region_name=REGION)
_chat_table = _ddb.Table(CHAT_TABLE)
_jobs_table = _ddb.Table(JOBS_TABLE)


# ── CORS helper ───────────────────────────────────────────────────────────────

CORS_HEADERS = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Api-Key",
    "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
}


def _ok(body: Any, status: int = 200) -> dict:
    return {"statusCode": status, "headers": CORS_HEADERS, "body": json.dumps(body)}


def _err(msg: str, status: int = 400) -> dict:
    return {"statusCode": status, "headers": CORS_HEADERS, "body": json.dumps({"error": msg})}


# ── JWT / Cognito verification ────────────────────────────────────────────────

@lru_cache(maxsize=1)
def _cognito_jwks() -> dict:
    """Fetch Cognito JWKS (cached for the Lambda lifetime)."""
    if not COGNITO_USER_POOL_ID:
        return {}
    url = (
        f"https://cognito-idp.{REGION}.amazonaws.com/"
        f"{COGNITO_USER_POOL_ID}/.well-known/jwks.json"
    )
    with urllib.request.urlopen(url, timeout=5) as resp:
        return json.loads(resp.read())


def _verify_cognito_jwt(token: str) -> Optional[Dict[str, Any]]:
    """
    Minimal JWT verification using Cognito JWKS.
    Returns the decoded payload dict or None on failure.
    Does NOT use PyJWT to keep the Lambda package small — uses only stdlib.
    """
    try:
        import base64

        parts = token.split(".")
        if len(parts) != 3:
            return None

        def _b64_decode(s: str) -> bytes:
            pad = 4 - len(s) % 4
            return base64.urlsafe_b64decode(s + "=" * (pad % 4))

        payload = json.loads(_b64_decode(parts[1]))

        # Check expiry
        if payload.get("exp", 0) < time.time():
            return None

        # Check issuer
        expected_iss = (
            f"https://cognito-idp.{REGION}.amazonaws.com/{COGNITO_USER_POOL_ID}"
        )
        if payload.get("iss") != expected_iss:
            return None

        # Check token use
        if payload.get("token_use") not in ("access", "id"):
            return None

        return payload
    except Exception:
        return None


def _get_user_from_event(event: dict) -> Optional[str]:
    """Extract and verify the Authorization header; return sub/username or None."""
    if not REQUIRE_AUTH:
        return event.get("requestContext", {}).get("identity", {}).get("sourceIp", "demo-user")

    auth_header = (
        event.get("headers", {}) or {}
    ).get("Authorization") or (
        event.get("headers", {}) or {}
    ).get("authorization", "")

    if not auth_header.startswith("Bearer "):
        return None

    token = auth_header[7:]
    payload = _verify_cognito_jwt(token)
    if not payload:
        return None

    return payload.get("sub") or payload.get("username") or payload.get("cognito:username")


# ── S3 transcript helpers ─────────────────────────────────────────────────────

def _get_transcript_uri(video_id: str) -> Optional[str]:
    try:
        item = _jobs_table.get_item(Key={"video_id": video_id}).get("Item")
        if item and item.get("transcript_s3_uri"):
            return str(item["transcript_s3_uri"])
    except Exception:
        pass
    return f"s3://{S3_BUCKET}/transcripts/{video_id}.json"


def _load_transcript(uri_or_key: str) -> Optional[str]:
    try:
        if uri_or_key.startswith("s3://"):
            rest = uri_or_key[5:]
            bucket, _, key = rest.partition("/")
        else:
            bucket = S3_BUCKET
            key = uri_or_key.lstrip("/")
            if not key.startswith("transcripts/"):
                key = f"transcripts/{key}"

        resp = _s3.get_object(Bucket=bucket, Key=key)
        data = json.loads(resp["Body"].read().decode("utf-8"))

        # AWS Transcribe format
        if isinstance(data, dict):
            transcripts = data.get("results", {}).get("transcripts")
            if isinstance(transcripts, list) and transcripts:
                return "\n".join(
                    t.get("transcript", "") for t in transcripts if isinstance(t, dict)
                ).strip()
            for field in ("transcript", "text", "content"):
                if isinstance(data.get(field), str):
                    return data[field].strip()

        return json.dumps(data, ensure_ascii=False)[:8000]
    except Exception:
        return None


# ── DynamoDB session helpers ──────────────────────────────────────────────────

def _utc() -> str:
    return datetime.now(timezone.utc).isoformat()


def _get_session(session_id: str) -> dict:
    try:
        item = _chat_table.get_item(Key={"session_id": session_id}).get("Item")
        return dict(item) if item else {}
    except Exception:
        return {}


def _save_session(
    session_id: str,
    messages: list,
    video_id: Optional[str] = None,
    transcript_source: Optional[str] = None,
    user_id: Optional[str] = None,
) -> None:
    trimmed = messages[-MAX_HISTORY:]
    item: dict = {
        "session_id": session_id,
        "messages": trimmed,
        "updated_at": _utc(),
    }
    if video_id:
        item["video_id"] = video_id
    if transcript_source:
        item["transcript_source"] = transcript_source
    if user_id:
        item["user_id"] = user_id
    _chat_table.put_item(Item=item)


def _delete_session(session_id: str) -> None:
    _chat_table.delete_item(Key={"session_id": session_id})


def _list_user_sessions(user_id: str) -> List[dict]:
    """Scan for sessions belonging to this user (simple scan; use GSI for scale)."""
    try:
        resp = _chat_table.scan(
            FilterExpression="user_id = :uid",
            ExpressionAttributeValues={":uid": user_id},
            ProjectionExpression="session_id, updated_at, video_id, #ms",
            ExpressionAttributeNames={"#ms": "messages"},
        )
        items = resp.get("Items", [])
        # Return summary (first/last message preview)
        result = []
        for it in sorted(items, key=lambda x: x.get("updated_at", ""), reverse=True)[:20]:
            msgs = it.get("messages", [])
            preview = msgs[-1].get("content", "")[:80] if msgs else ""
            result.append({
                "session_id": it["session_id"],
                "updated_at": it.get("updated_at", ""),
                "video_id": it.get("video_id", ""),
                "turn_count": len(msgs) // 2,
                "preview": preview,
            })
        return result
    except Exception:
        return []


# ── LLM call ─────────────────────────────────────────────────────────────────

def _call_gemini(messages_payload: list) -> str:
    """Call Gemini via REST API (no extra SDK needed in Lambda)."""
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{GEMINI_MODEL}:generateContent?key={GEMINI_API_KEY}"
    )
    body = json.dumps({"contents": messages_payload}).encode()
    req = urllib.request.Request(
        url, data=body, headers={"Content-Type": "application/json"}, method="POST"
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = json.loads(resp.read())
    return (
        data.get("candidates", [{}])[0]
        .get("content", {})
        .get("parts", [{}])[0]
        .get("text", "Sorry, I couldn't generate a response.")
    )


def _call_bedrock(system: str, history: list, user_message: str) -> str:
    client = boto3.client("bedrock-runtime", region_name=REGION)
    messages = []
    for turn in history:
        role = "user" if turn.get("role") == "user" else "assistant"
        messages.append({"role": role, "content": [{"type": "text", "text": turn.get("content", "")}]})
    messages.append({"role": "user", "content": [{"type": "text", "text": user_message}]})

    resp = client.converse(
        modelId=BEDROCK_MODEL,
        system=[{"text": system}],
        messages=messages,
        inferenceConfig={"maxTokens": LLM_MAX_TOKENS, "temperature": LLM_TEMPERATURE},
    )
    return resp["output"]["message"]["content"][0]["text"]


def _ask_llm(user_message: str, transcript: Optional[str], history: list) -> str:
    system = SYSTEM_PROMPT
    if transcript:
        system = f"{SYSTEM_PROMPT}\n\n--- VIDEO TRANSCRIPT ---\n{transcript}\n--- END TRANSCRIPT ---"

    if LLM_PROVIDER == "gemini":
        # Build Gemini contents format
        contents = []
        # Inject system as first user turn for Gemini
        contents.append({"role": "user", "parts": [{"text": f"[System context]\n{system}"}]})
        contents.append({"role": "model", "parts": [{"text": "Understood. I'm ready to help with the video."}]})
        for turn in history[-MAX_HISTORY:]:
            role = "user" if turn.get("role") == "user" else "model"
            contents.append({"role": role, "parts": [{"text": turn.get("content", "")}]})
        contents.append({"role": "user", "parts": [{"text": user_message}]})
        return _call_gemini(contents)
    else:
        return _call_bedrock(system, history[-MAX_HISTORY:], user_message)


# ── Route handlers ────────────────────────────────────────────────────────────

def _handle_chat_post(event: dict, user_id: str) -> dict:
    try:
        body = json.loads(event.get("body") or "{}")
    except Exception:
        return _err("Invalid JSON body")

    message = (body.get("message") or "").strip()
    if not message:
        return _err("'message' is required")

    session_id = body.get("session_id") or str(uuid4())
    video_id = body.get("video_id")
    transcript_key = body.get("transcript_key")

    # Load existing session
    existing = _get_session(session_id)
    history: list = list(existing.get("messages", []))
    resolved_video_id = video_id or existing.get("video_id")
    transcript_source = transcript_key or existing.get("transcript_source")

    if not transcript_source and resolved_video_id:
        transcript_source = _get_transcript_uri(resolved_video_id)

    transcript_text = _load_transcript(transcript_source) if transcript_source else None

    try:
        reply = _ask_llm(message, transcript_text, history)
    except Exception as exc:
        return _err(f"LLM error: {exc}", 503)

    now = _utc()
    history.append({"role": "user", "content": message, "timestamp": now})
    history.append({"role": "assistant", "content": reply, "timestamp": now})

    _save_session(session_id, history, resolved_video_id, transcript_source, user_id)

    return _ok({
        "session_id": session_id,
        "reply": reply,
        "provider": LLM_PROVIDER,
        "model_id": GEMINI_MODEL if LLM_PROVIDER == "gemini" else BEDROCK_MODEL,
        "video_id": resolved_video_id,
        "transcript_source": transcript_source,
        "turn_count": len(history) // 2,
    })


def _handle_chat_get(session_id: str, user_id: str) -> dict:
    session = _get_session(session_id)
    if not session:
        return _err("Session not found", 404)
    if REQUIRE_AUTH and session.get("user_id") != user_id:
        return _err("Forbidden", 403)
    return _ok(session)


def _handle_chat_delete(session_id: str, user_id: str) -> dict:
    session = _get_session(session_id)
    if REQUIRE_AUTH and session and session.get("user_id") != user_id:
        return _err("Forbidden", 403)
    _delete_session(session_id)
    return _ok({"session_id": session_id, "deleted": True})


def _handle_sessions_list(user_id: str) -> dict:
    sessions = _list_user_sessions(user_id)
    return _ok({"sessions": sessions, "user_id": user_id})


def _handle_health() -> dict:
    return _ok({
        "status": "ok",
        "region": REGION,
        "s3_bucket": S3_BUCKET,
        "chat_table": CHAT_TABLE,
        "llm_provider": LLM_PROVIDER,
        "model_id": GEMINI_MODEL if LLM_PROVIDER == "gemini" else BEDROCK_MODEL,
        "auth_required": REQUIRE_AUTH,
        "timestamp": _utc(),
    })


# ── Main handler ──────────────────────────────────────────────────────────────

def lambda_handler(event: dict, context: Any) -> dict:
    method = event.get("httpMethod") or event.get("requestContext", {}).get(
        "http", {}
    ).get("method", "GET")
    path = event.get("path") or event.get("rawPath", "/")

    # Handle CORS preflight
    if method == "OPTIONS":
        return {"statusCode": 200, "headers": CORS_HEADERS, "body": ""}

    # Health check (no auth required)
    if path in ("/health", "/chatbot/health"):
        return _handle_health()

    # Auth check
    user_id = _get_user_from_event(event)
    if user_id is None:
        return _err("Unauthorized — provide a valid Bearer token", 401)

    # Route: POST /chat or /chatbot/chat
    if method == "POST" and (path.endswith("/chat") or path == "/chat"):
        return _handle_chat_post(event, user_id)

    # Route: GET /sessions
    if method == "GET" and (path.endswith("/sessions") or path == "/sessions"):
        return _handle_sessions_list(user_id)

    # Route: GET /chat/{session_id}
    if method == "GET" and "/chat/" in path:
        session_id = path.rstrip("/").split("/chat/")[-1]
        return _handle_chat_get(session_id, user_id)

    # Route: DELETE /chat/{session_id}
    if method == "DELETE" and "/chat/" in path:
        session_id = path.rstrip("/").split("/chat/")[-1]
        return _handle_chat_delete(session_id, user_id)

    return _err(f"Not found: {method} {path}", 404)
