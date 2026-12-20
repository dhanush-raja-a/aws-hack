/**
 * videoFrames.js — Extract a cover thumbnail and evenly-spaced key frames
 * directly in the browser using <video> + <canvas> before uploading to S3.
 */

function seekAndCapture(video, canvas, timeSec, maxWidth = 640, quality = 0.78) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (blob) => {
      if (settled) return;
      settled = true;
      video.removeEventListener("seeked", onSeeked);
      clearTimeout(timer);
      resolve(blob);
    };

    const onSeeked = () => {
      try {
        const vw = video.videoWidth || 640;
        const vh = video.videoHeight || 360;
        const scale = Math.min(1, maxWidth / vw);
        canvas.width = Math.max(1, Math.round(vw * scale));
        canvas.height = Math.max(1, Math.round(vh * scale));
        const ctx = canvas.getContext("2d");
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => finish(blob), "image/jpeg", quality);
      } catch {
        finish(null);
      }
    };

    const timer = setTimeout(() => finish(null), 4000);
    video.addEventListener("seeked", onSeeked);
    video.currentTime = Math.max(0, timeSec);
  });
}

/**
 * Extract a cover thumbnail and up to `frameCount` evenly-spaced JPEG frames.
 * Never throws: if the browser cannot decode the video codec, returns empty frames.
 *
 * @param {File} file
 * @param {number} [frameCount=6]
 * @returns {Promise<{ duration: number, thumbnailBlob: Blob|null, frames: Array<{ index: number, timestamp_sec: number, blob: Blob }> }>}
 */
export async function extractVideoFrames(file, frameCount = 6) {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;

  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("metadata timeout")), 8000);
      video.onloadedmetadata = () => {
        clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timer);
        reject(new Error("video decode error"));
      };
    });

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    if (!duration || !video.videoWidth) {
      return { duration: 0, thumbnailBlob: null, frames: [] };
    }

    const canvas = document.createElement("canvas");
    const thumbTime = Math.min(2, duration * 0.15);
    const thumbnailBlob = await seekAndCapture(video, canvas, thumbTime, 560, 0.8);

    const count = Math.min(frameCount, Math.max(1, Math.floor(duration / 2) || 1));
    const frames = [];
    for (let i = 0; i < count; i++) {
      const ts = count === 1
        ? Number((duration * 0.5).toFixed(1))
        : Number((((i + 0.5) / count) * duration).toFixed(1));
      const blob = await seekAndCapture(video, canvas, ts, 640, 0.76);
      if (blob) {
        frames.push({ index: frames.length, timestamp_sec: ts, blob });
      }
    }

    return { duration, thumbnailBlob, frames };
  } catch {
    return { duration: 0, thumbnailBlob: null, frames: [] };
  } finally {
    URL.revokeObjectURL(url);
  }
}
