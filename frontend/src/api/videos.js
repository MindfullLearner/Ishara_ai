// Video quality gate + private storage API (real backend).
import { API_BASE_URL } from "./config";
import { getAccessToken, logoutUser } from "./auth";

function messageFrom(detail, fallback) {
  if (typeof detail === "string" && detail.trim()) return detail;
  if (Array.isArray(detail)) {
    const text = detail.map((d) => d?.msg).filter(Boolean).join(" ");
    if (text) return text;
  }
  return fallback;
}

async function request(path, options = {}, fallback = "Request failed. Please try again.", { raw = false } = {}) {
  const token = getAccessToken();
  if (!token) throw Object.assign(new Error("Your session has expired. Please log in again."), { status: 401 });
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: {
        ...(options.json ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {}),
        Authorization: `Bearer ${token}`,
      },
      body: options.json ? JSON.stringify(options.json) : options.body,
    });
  } catch {
    throw new Error("Cannot connect to ISHARA AI. Please check that the backend is running.");
  }
  if (response.status === 401) {
    logoutUser();
    window.dispatchEvent(new Event("ishara:session-expired"));
  }
  if (raw && response.ok) return response;
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(messageFrom(data.detail, fallback)), { status: response.status });
  return data;
}

const sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => { clearTimeout(t); reject(new DOMException("aborted", "AbortError")); }, { once: true });
  });

/**
 * POST multipart with real upload progress (fetch can't report it) and abort.
 * Resolves with the parsed JSON body; rejects like request().
 */
function uploadWithProgress(path, body, { onUploadProgress, signal, fallback }) {
  const token = getAccessToken();
  if (!token) return Promise.reject(Object.assign(new Error("Your session has expired. Please log in again."), { status: 401 }));
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    if (signal?.aborted) {
      reject(new DOMException("aborted", "AbortError"));
      return;
    }
    signal?.addEventListener("abort", abort, { once: true });
    xhr.open("POST", `${API_BASE_URL}${path}`);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.responseType = "json";
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onUploadProgress?.(event.loaded / event.total);
    };
    xhr.onload = () => {
      signal?.removeEventListener("abort", abort);
      const data = xhr.response || {};
      if (xhr.status === 401) {
        logoutUser();
        window.dispatchEvent(new Event("ishara:session-expired"));
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(Object.assign(new Error(messageFrom(data.detail, fallback)), { status: xhr.status }));
    };
    xhr.onerror = () => {
      signal?.removeEventListener("abort", abort);
      reject(new Error("Cannot connect to ISHARA AI. Please check that the backend is running."));
    };
    xhr.onabort = () => reject(new DOMException("aborted", "AbortError"));
    xhr.send(body);
  });
}

/**
 * Upload to the backend, which runs the authoritative MediaPipe check. The
 * server deletes the video as soon as the check ends (pass or fail); only
 * metadata is kept. Resolves with { result }.
 *
 * onUploadProgress(0..1) reports the upload; onProgress(0..1) the check.
 */
export async function submitVideoForCheck(
  file,
  { source = "upload", consent, clipDuration, onProgress, onUploadProgress, signal } = {}
) {
  const body = new FormData();
  body.append("file", file);
  body.append("consent", consent ? "true" : "false");
  body.append("source", source);
  if (Number.isFinite(clipDuration)) body.append("clip_duration_seconds", String(Math.round(clipDuration)));
  const { job_id: jobId } = await uploadWithProgress("/api/videos", body, {
    onUploadProgress,
    signal,
    fallback: "Could not upload your video.",
  });
  onUploadProgress?.(1);
  onProgress?.(0.02);
  for (;;) {
    await sleep(700, signal);
    const job = await request(`/api/videos/jobs/${encodeURIComponent(jobId)}`, { signal }, "Could not check your video.");
    onProgress?.(job.progress ?? 0);
    if (job.state === "done" || job.state === "error") return { result: job.result, submission: job.submission };
  }
}

export function getQualityStatus() {
  return request("/api/videos/quality/status", {}, "Could not reach the quality check.");
}

export function listMyVideos() {
  return request("/api/videos?limit=200", {}, "Could not load your videos.");
}

export function deleteMyVideo(id) {
  return request(`/api/videos/${encodeURIComponent(id)}`, { method: "DELETE" }, "Could not delete this video.");
}

/**
 * Private videos need the auth header, so they're fetched as a blob and
 * played from an object URL. Caller must URL.revokeObjectURL() it.
 */
export async function fetchVideoObjectUrl(id) {
  const response = await request(`/api/videos/${encodeURIComponent(id)}/stream`, {}, "Could not load this video.", { raw: true });
  const blob = await response.blob();
  return { url: URL.createObjectURL(blob), revoke: true };
}

// ---------------- admin ----------------

export function adminListVideos({ status, source, search, page = 1, pageSize = 20 } = {}) {
  const q = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
  if (status) q.set("status", status);
  if (source) q.set("source", source);
  if (search) q.set("search", search);
  return request(`/api/admin/videos?${q}`, {}, "Could not load video submissions.");
}

export function adminGetVideo(id) {
  return request(`/api/admin/videos/${encodeURIComponent(id)}`, {}, "Could not load this submission.");
}

export function adminUpdateVideo(id, changes) {
  return request(`/api/admin/videos/${encodeURIComponent(id)}`, { method: "PATCH", json: changes }, "Could not update this submission.");
}

export function adminDeleteVideo(id) {
  return request(`/api/admin/videos/${encodeURIComponent(id)}`, { method: "DELETE" }, "Could not delete this submission.");
}

export function adminVideoAccessLog(id) {
  return request(`/api/admin/videos/${encodeURIComponent(id)}/access-log`, {}, "Could not load the access log.");
}
