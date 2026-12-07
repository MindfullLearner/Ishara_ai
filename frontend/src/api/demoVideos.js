// Demo-mode video submissions: simulated private storage in sessionStorage.
// Real video bytes are kept only in memory (object URLs) for this tab, so a
// reload keeps the records but not the preview. Nothing leaves the browser.

const KEY = "ishara_demo_video_submissions";
const LOG_KEY = "ishara_demo_video_access_log";
const LOGS_KEY = "ishara_demo_system_logs";
const ACTIVITY_KEY = "ishara_demo_processing_activity";
const SESSION_KEY = "ishara_demo_session";
const previews = new Map();

const hoursAgo = (h) => new Date(Date.now() - h * 3600 * 1000).toISOString();

function read(key, seed) {
  try {
    const raw = sessionStorage.getItem(key);
    if (raw) return JSON.parse(raw);
  } catch {
    /* re-seed */
  }
  const value = seed();
  write(key, value);
  return value;
}

function write(key, value) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota */
  }
}

function sessionUser() {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
  } catch {
    return null;
  }
}

function sampleCheck(score) {
  return {
    passed: true,
    score,
    passRatio: score / 100,
    framesChecked: 42,
    durationSeconds: 7,
    width: 1280,
    height: 720,
    reasons: [],
    stats: { handsRatio: score / 100, upperBodyRatio: 0.98, singlePersonRatio: 1, lightingOkRatio: 1, sharpRatio: 0.95 },
    criteriaVersion: 1,
    demo: true,
  };
}

function seedSubmissions() {
  const people = [
    { id: 102, full_name: "Ayesha Siddiqui", email: "ayesha.demo@ishara.ai" },
    { id: 104, full_name: "Bilal Ahmed", email: "bilal.demo@ishara.ai" },
    { id: 105, full_name: "Sana Khan", email: "sana.demo@ishara.ai" },
  ];
  const rows = [
    [0, "accepted", "camera", 2, 92, "Camera recording"],
    [1, "under_review", "upload", 9, 81, "greeting_phrase.mp4"],
    [2, "approved", "upload", 30, 96, "thank_you.webm"],
    [0, "rejected", "camera", 52, 74, "Camera recording"],
  ];
  return rows.map(([p, status, source, hours, score, name], i) => ({
    id: 9001 + i,
    user_id: people[p].id,
    user: people[p],
    file_ext: source === "camera" ? "webm" : name.split(".").pop(),
    size_bytes: 2_400_000 + i * 900_000,
    duration_seconds: 5 + i * 2,
    width: 1280,
    height: 720,
    quality_score: score,
    quality_check: sampleCheck(score),
    status,
    source,
    original_filename: source === "camera" ? null : name,
    consent_given: true,
    consent_at: hoursAgo(hours),
    created_at: hoursAgo(hours),
    reviewed_by: status === "approved" || status === "rejected" ? 1 : null,
    reviewed_at: status === "approved" || status === "rejected" ? hoursAgo(hours - 1) : null,
    notes: status === "rejected" ? "Signing partly outside the frame (Demo Data)." : null,
    demo: true,
  }));
}

function all() {
  return read(KEY, seedSubmissions);
}

function save(list) {
  write(KEY, list);
}

function addLog(entry) {
  const logs = read(LOGS_KEY, () => []);
  logs.unshift({ id: Date.now() + Math.random(), timestamp: new Date().toISOString(), request_id: null, source: "videos.demo", ...entry });
  write(LOGS_KEY, logs.slice(0, 500));
}

function addActivity(entry) {
  const list = read(ACTIVITY_KEY, () => []);
  list.unshift({ id: Date.now(), request_id: `DEMO-REQ-${Math.random().toString(16).slice(2, 8).toUpperCase()}`, created_at: new Date().toISOString(), output_type: "quality_check", ...entry });
  write(ACTIVITY_KEY, list);
}

function accessLog(submissionId, action, details = "") {
  const user = sessionUser();
  const list = read(LOG_KEY, () => []);
  list.unshift({ id: Date.now() + Math.random(), submission_id: submissionId, action, actor_id: user?.id ?? null, actor_name: user?.full_name ?? "Demo admin", actor_role: user?.role ?? "admin", details, created_at: new Date().toISOString() });
  write(LOG_KEY, list.slice(0, 500));
}

/** Record the outcome of a browser quality check in demo mode. */
export function demoRecordCheck({ file, result, source, clipDuration }) {
  const user = sessionUser() || { id: 102, full_name: "Ayesha Siddiqui", email: "ayesha.demo@ishara.ai" };
  const codes = (result.reasons || []).map((r) => r.code).join(", ") || "none";
  addActivity({
    input_source: source,
    status: result.passed ? "completed" : "failed",
    clip_duration_seconds: Math.round(result.durationSeconds ?? clipDuration ?? 0),
    processing_time_seconds: 1,
    error_message: result.passed ? null : `Quality check failed: ${codes}`,
  });
  if (!result.passed) {
    addLog({ severity: "WARNING", event: "Video rejected by quality check", details: `Demo: score ${result.score}, reasons: ${codes}. Nothing stored.` });
    return null;
  }
  const list = all();
  const id = Math.max(9000, ...list.map((s) => s.id)) + 1;
  const name = file?.name || "recording.webm";
  const record = {
    id,
    user_id: user.id,
    user: { id: user.id, full_name: user.full_name, email: user.email },
    file_ext: name.split(".").pop()?.toLowerCase() || "webm",
    size_bytes: file?.size || 0,
    duration_seconds: result.durationSeconds,
    width: result.width,
    height: result.height,
    quality_score: result.score,
    quality_check: { ...result, demo: true },
    status: "accepted",
    source,
    original_filename: source === "camera" ? null : name,
    consent_given: true,
    consent_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    reviewed_by: null,
    reviewed_at: null,
    notes: null,
    demo: true,
  };
  if (file) previews.set(id, URL.createObjectURL(file));
  save([record, ...list]);
  addLog({ severity: "INFO", event: "Video accepted", details: `Demo: video #${id} stored in simulated storage (score ${result.score}).` });
  return record;
}

export function demoListMyVideos() {
  const user = sessionUser();
  return all().filter((s) => !user || s.user_id === user.id);
}

export function demoDeleteVideo(id) {
  save(all().filter((s) => s.id !== Number(id)));
  const url = previews.get(Number(id));
  if (url) URL.revokeObjectURL(url);
  previews.delete(Number(id));
  accessLog(null, "delete", `Deleted video #${id} (demo).`);
  addLog({ severity: "INFO", event: "Video deleted", details: `Demo: video #${id} removed.` });
  return null;
}

export function demoVideoPreviewUrl(id) {
  return previews.get(Number(id)) || null;
}

export function demoAdminListVideos({ status, source, search, page = 1, pageSize = 20 } = {}) {
  let list = all();
  if (status) list = list.filter((s) => s.status === status);
  if (source) list = list.filter((s) => s.source === source);
  if (search) {
    const q = search.trim().toLowerCase().replace(/^#/, "");
    list = list.filter((s) => String(s.id) === q || s.user?.full_name.toLowerCase().includes(q) || s.user?.email.toLowerCase().includes(q) || (s.original_filename || "").toLowerCase().includes(q));
  }
  const counts = { accepted: 0, under_review: 0, approved: 0, rejected: 0 };
  all().forEach((s) => { counts[s.status] = (counts[s.status] || 0) + 1; });
  const start = (page - 1) * pageSize;
  return { items: list.slice(start, start + pageSize).map(({ quality_check, ...rest }) => rest), total: list.length, page, page_size: pageSize, counts };
}

export function demoAdminGetVideo(id) {
  const sub = all().find((s) => s.id === Number(id));
  if (!sub) throw Object.assign(new Error("Video not found."), { status: 404 });
  accessLog(sub.id, "view");
  return sub;
}

export function demoAdminUpdateVideo(id, { status, notes }) {
  const user = sessionUser();
  const list = all();
  const sub = list.find((s) => s.id === Number(id));
  if (!sub) throw Object.assign(new Error("Video not found."), { status: 404 });
  const changes = [];
  if (status && status !== sub.status) { changes.push(`status ${sub.status} -> ${status}`); sub.status = status; }
  if (notes !== undefined) { sub.notes = notes?.trim() || null; changes.push("notes updated"); }
  if (changes.length) {
    sub.reviewed_by = user?.id ?? 1;
    sub.reviewed_at = new Date().toISOString();
    save(list);
    accessLog(sub.id, status === "approved" ? "approve" : status === "rejected" ? "reject" : "update", changes.join("; "));
    addLog({ severity: "INFO", event: "Video submission reviewed", details: `Demo: video #${sub.id}: ${changes.join("; ")}.` });
  }
  return sub;
}

export function demoAdminAccessLog(id) {
  return read(LOG_KEY, () => []).filter((l) => l.submission_id === Number(id));
}

export function demoVideoSummary() {
  const list = all();
  const by = { accepted: 0, under_review: 0, approved: 0, rejected: 0 };
  list.forEach((s) => { by[s.status] = (by[s.status] || 0) + 1; });
  const dayAgo = Date.now() - 86400000;
  return {
    total: list.length,
    last_24h: list.filter((s) => new Date(s.created_at).getTime() >= dayAgo).length,
    by_status: by,
    latest: [...list].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5).map(({ quality_check, ...rest }) => rest),
  };
}
