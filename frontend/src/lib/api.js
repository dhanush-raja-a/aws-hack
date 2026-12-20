/**
 * api.js — All API calls to the two API Gateway stages.
 *
 * CHATBOT_API  → https://gid01tdlmk.execute-api.ap-south-1.amazonaws.com/default
 *   POST /chat           – send a message
 *   GET  /chat/:id       – fetch session history
 *   DELETE /chat/:id     – delete session
 *   GET  /health         – liveness check
 *
 * VIDORAA_API  → https://r3oqxszyaj.execute-api.ap-south-1.amazonaws.com
 *   POST /videos/upload-url – get presigned S3 upload URL
 *   GET  /transcript/:id    – fetch raw transcript JSON
 */

export const CHATBOT_BASE = "https://gid01tdlmk.execute-api.ap-south-1.amazonaws.com/default";
export const VIDORAA_BASE  = "https://r3oqxszyaj.execute-api.ap-south-1.amazonaws.com";

// ── helpers ────────────────────────────────────────────────────────────────

function authHeader(token) {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request(url, opts = {}) {
  const res = await fetch(url, { ...opts, headers: { "Content-Type": "application/json", ...(opts.headers || {}) } });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  if (!res.ok) throw Object.assign(new Error(data?.error || data?.detail || `HTTP ${res.status}`), { status: res.status, data });
  return data;
}

// ── Chatbot API ────────────────────────────────────────────────────────────

export async function healthCheck() {
  return request(`${CHATBOT_BASE}/health`);
}

/**
 * @param {{ message: string, session_id?: string, video_id?: string }} payload
 * @param {string} [token]
 */
export async function sendChat(payload, token) {
  return request(`${CHATBOT_BASE}/chat`, {
    method: "POST",
    headers: authHeader(token),
    body: JSON.stringify(payload),
  });
}

export async function getSession(sessionId, token) {
  return request(`${CHATBOT_BASE}/chat/${sessionId}`, {
    headers: authHeader(token),
  });
}

export async function deleteSession(sessionId, token) {
  return request(`${CHATBOT_BASE}/chat/${sessionId}`, {
    method: "DELETE",
    headers: authHeader(token),
  });
}

export async function listSessions(videoId, token) {
  const qs = videoId ? `?video_id=${encodeURIComponent(videoId)}` : "";
  return request(`${CHATBOT_BASE}/sessions${qs}`, {
    headers: authHeader(token),
  });
}

export async function analyzeFrames(videoId, token) {
  return request(`${CHATBOT_BASE}/videos/${encodeURIComponent(videoId)}/analyze-frames`, {
    method: "POST",
    headers: authHeader(token),
  });
}

export async function generateGuide(videoId, force = false, token) {
  const qs = force ? "?force=true" : "";
  return request(`${CHATBOT_BASE}/videos/${encodeURIComponent(videoId)}/guide${qs}`, {
    method: "POST",
    headers: authHeader(token),
  });
}

// ── Vidoraa Upload API ─────────────────────────────────────────────────────

/**
 * @param {{ user_id: string, filename: string, content_type: string, org_id?: string, language_code?: string, frame_timestamps?: number[] }} payload
 */
export async function getUploadUrl(payload) {
  return request(`${VIDORAA_BASE}/videos/upload-url`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function uploadBlobToS3(presignedUrl, blob, contentType = "image/jpeg") {
  const res = await fetch(presignedUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: blob,
  });
  if (!res.ok) throw new Error(`S3 blob upload failed: ${res.status}`);
}

export async function listVideos(params = {}) {
  const qs = new URLSearchParams();
  if (params.org_id) qs.set("org_id", params.org_id);
  if (params.user_id) qs.set("user_id", params.user_id);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return request(`${VIDORAA_BASE}/videos${suffix}`);
}

/**
 * Upload a File directly to S3 using the presigned URL.
 * @param {string}   presignedUrl
 * @param {File}     file
 * @param {function} onProgress  – called with 0–100
 * @param {string}   [contentType]
 */
export function uploadToS3(presignedUrl, file, onProgress, contentType) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", presignedUrl);
    xhr.setRequestHeader("Content-Type", contentType || file.type || "video/mp4");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => xhr.status < 300 ? resolve() : reject(new Error(`S3 upload failed: ${xhr.status}`));
    xhr.onerror = () => reject(new Error("Network error during S3 upload"));
    xhr.send(file);
  });
}

export async function getTranscript(videoId, token) {
  return request(`${VIDORAA_BASE}/transcript/${videoId}`, {
    headers: authHeader(token),
  });
}

// ── Cognito (direct REST — no Amplify SDK) ─────────────────────────────────

const COGNITO_REGION = "ap-south-1";

/**
 * Raw Cognito InitiateAuth (USER_PASSWORD_AUTH).
 * Returns the full AuthenticationResult or ChallengeName + Session.
 */
export async function cognitoLogin(clientId, username, password) {
  const res = await fetch(`https://cognito-idp.${COGNITO_REGION}.amazonaws.com/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-amz-json-1.1",
      "X-Amz-Target": "AWSCognitoIdentityProviderService.InitiateAuth",
    },
    body: JSON.stringify({
      AuthFlow: "USER_PASSWORD_AUTH",
      ClientId: clientId,
      AuthParameters: { USERNAME: username, PASSWORD: password },
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.message || "Login failed");
  return data;
}

/**
 * Respond to MFA_SETUP or SOFTWARE_TOKEN_MFA challenge.
 */
export async function cognitoMfaChallenge(clientId, session, challengeName, mfaCode, username) {
  const responses = { USERNAME: username, SOFTWARE_TOKEN_MFA_CODE: mfaCode };
  const res = await fetch(`https://cognito-idp.${COGNITO_REGION}.amazonaws.com/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-amz-json-1.1",
      "X-Amz-Target": "AWSCognitoIdentityProviderService.RespondToAuthChallenge",
    },
    body: JSON.stringify({
      ClientId: clientId,
      ChallengeName: challengeName,
      Session: session,
      ChallengeResponses: responses,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.message || "MFA verification failed");
  return data;
}

/**
 * Sign up a new user.
 */
export async function cognitoSignUp(clientId, username, password, email) {
  const res = await fetch(`https://cognito-idp.${COGNITO_REGION}.amazonaws.com/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-amz-json-1.1",
      "X-Amz-Target": "AWSCognitoIdentityProviderService.SignUp",
    },
    body: JSON.stringify({
      ClientId: clientId,
      Username: username,
      Password: password,
      UserAttributes: [{ Name: "email", Value: email }],
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.message || "Sign up failed");
  return data;
}

/**
 * Confirm sign-up with the email verification code.
 */
export async function cognitoConfirmSignUp(clientId, username, code) {
  const res = await fetch(`https://cognito-idp.${COGNITO_REGION}.amazonaws.com/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-amz-json-1.1",
      "X-Amz-Target": "AWSCognitoIdentityProviderService.ConfirmSignUp",
    },
    body: JSON.stringify({ ClientId: clientId, Username: username, ConfirmationCode: code }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.message || "Confirmation failed");
  return data;
}
