// Video quality gate + private storage API (real backend) with demo fallbacks.
import { API_BASE_URL, IS_DEMO_MODE } from "./config";
import { getAccessToken, logoutUser } from "./auth";
import {
  demoAdminAccessLog,
  demoAdminGetVideo,
  demoAdminListVideos,
  demoAdminUpdateVideo,
  demoDeleteVideo,
  demoListMyVideos,
  demoRecordCheck,
  demoVideoPreviewUrl,
} from "./demoVideos";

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
 * Real mode: upload to the backend, which runs the authoritative MediaPipe
 * check and stores the video only if it passes. Resolves with
 * { result, submission }.
 */
export async function submitVideoForCheck(file, { source = "upload", consent, clipDuration, onProgress, signal } = {}) {
  const body = new FormData();
  body.append("file", file);
  body.append("consent", consent ? "true" : "false");
  body.append("source", source);
  if (Number.isFinite(clipDuration)) body.append("clip_duration_seconds", String(Math.round(clipDuration)));
  const { job_id: jobId } = await request("/api/videos", { method: "POST", body, signal }, "Could not upload your video.");
  onProgress?.(0.02);
  for (;;) {
    await sleep(700, signal);
    const job = await request(`/api/videos/jobs/${encodeURIComponent(jobId)}`, { signal }, "Could not check your video.");
    onProgress?.(job.progress ?? 0);
    if (job.state === "done" || job.state === "error") return { result: job.result, submission: job.submission };
  }
}

/** Demo mode: store the browser-check outcome in the simulated storage. */
export function recordDemoCheck(args) {
  return demoRecordCheck(args);
}

export function getQualityStatus() {
  if (IS_DEMO_MODE) return Promise.resolve({ available: true, demo: true });
  return request("/api/videos/quality/status", {}, "Could not reach the quality check.");
}

export function listMyVideos() {
  if (IS_DEMO_MODE) return Promise.resolve(demoListMyVideos());
  return request("/api/videos?limit=200", {}, "Could not load your videos.");
}

export function deleteMyVideo(id) {
  if (IS_DEMO_MODE) return Promise.resolve(demoDeleteVideo(id));
  return request(`/api/videos/${encodeURIComponent(id)}`, { method: "DELETE" }, "Could not delete this video.");
}

/**
 * Private videos need the auth header, so they're fetched as a blob and
 * played from an object URL. Caller must URL.revokeObjectURL() it.
 * Returns null in demo mode when the preview isn't in memory.
 */
export async function fetchVideoObjectUrl(id) {
  if (IS_DEMO_MODE) {
    const url = demoVideoPreviewUrl(id);
    return url ? { url, revoke: false } : null;
  }
  const response = await request(`/api/videos/${encodeURIComponent(id)}/stream`, {}, "Could not load this video.", { raw: true });
  const blob = await response.blob();
  return { url: URL.createObjectURL(blob), revoke: true };
}

// ---------------- admin ----------------

export function adminListVideos({ status, source, search, page = 1, pageSize = 20 } = {}) {
  if (IS_DEMO_MODE) return Promise.resolve(demoAdminListVideos({ status, source, search, page, pageSize }));
  const q = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
  if (status) q.set("status", status);
  if (source) q.set("source", source);
  if (search) q.set("search", search);
  return request(`/api/admin/videos?${q}`, {}, "Could not load video submissions.");
}

export function adminGetVideo(id) {
  if (IS_DEMO_MODE) return Promise.resolve().then(() => demoAdminGetVideo(id));
  return request(`/api/admin/videos/${encodeURIComponent(id)}`, {}, "Could not load this submission.");
}

export function adminUpdateVideo(id, changes) {
  if (IS_DEMO_MODE) return Promise.resolve().then(() => demoAdminUpdateVideo(id, changes));
  return request(`/api/admin/videos/${encodeURIComponent(id)}`, { method: "PATCH", json: changes }, "Could not update this submission.");
}

export function adminDeleteVideo(id) {
  if (IS_DEMO_MODE) return Promise.resolve(demoDeleteVideo(id));
  return request(`/api/admin/videos/${encodeURIComponent(id)}`, { method: "DELETE" }, "Could not delete this submission.");
}

export function adminVideoAccessLog(id) {
  if (IS_DEMO_MODE) return Promise.resolve(demoAdminAccessLog(id));
  return request(`/api/admin/videos/${encodeURIComponent(id)}/access-log`, {}, "Could not load the access log.");
}
