import { API_BASE_URL } from "./config";
import { getAccessToken, logoutUser } from "./auth";

function errorMessage(detail, fallback) {
  if (typeof detail === "string" && detail.trim()) return detail;
  if (detail && typeof detail === "object" && typeof detail.message === "string") {
    return detail.message;
  }
  if (Array.isArray(detail)) {
    const text = detail.map((item) => item?.msg).filter(Boolean).join(" ");
    if (text) return text;
  }
  return fallback;
}

async function authorizedFetch(path, options = {}, fallbackMessage) {
  const token = getAccessToken();
  if (!token) {
    const error = new Error("Your session has expired. Please log in again.");
    error.status = 401;
    throw error;
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: { ...(options.headers || {}), Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new Error(
      "Cannot connect to ISHARA AI. Please check that the backend is running."
    );
  }

  if (response.status === 401) {
    logoutUser();
    window.dispatchEvent(new Event("ishara:session-expired"));
  }
  if (response.status === 204) return null;

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(errorMessage(data.detail, fallbackMessage));
    error.status = response.status;
    if (data.detail && typeof data.detail === "object" && data.detail.code) {
      error.code = data.detail.code;
    }
    throw error;
  }
  return data;
}

/** { available } — false until a PSL recognition model is connected. */
export function getRecognitionStatus() {
  return authorizedFetch("/api/translate/status", {}, "Couldn’t reach sign recognition.");
}

/**
 * After a passed quality check: translate only when a model can actually run.
 * Resolves { translation } or { unavailable: true }; never invents a result.
 */
export async function translateIfAvailable(file, options) {
  try {
    const status = await getRecognitionStatus();
    if (status && status.available === false) return { unavailable: true };
  } catch {
    // Fall through: the translate endpoint answers RECOGNIZER_UNAVAILABLE itself.
  }
  try {
    return { translation: await translateVideo(file, options) };
  } catch (error) {
    if (error?.code === "RECOGNIZER_UNAVAILABLE") return { unavailable: true };
    throw error;
  }
}

/** Upload a video (File) and get the translation back. */
export async function translateVideo(file, { inputSource, clipDuration } = {}) {

  const query = new URLSearchParams({ input_source: inputSource || "upload" });
  if (Number.isFinite(clipDuration)) {
    query.set("clip_duration_seconds", String(Math.round(clipDuration)));
  }
  const body = new FormData();
  body.append("file", file);

  return authorizedFetch(
    `/api/translate?${query.toString()}`,
    { method: "POST", body },
    "Translation failed. Please try again."
  );
}

export function getMyTranslations() {
  return authorizedFetch(
    "/api/translations?limit=200",
    {},
    "Could not load your translation history."
  );
}

export function deleteMyTranslation(id) {
  return authorizedFetch(
    `/api/translations/${encodeURIComponent(id)}`,
    { method: "DELETE" },
    "Could not delete this translation."
  );
}

/** Convert an API translation into the row shape used by TranslationHistory. */
export function toHistoryRecord(item) {
  return {
    id: item.id,
    source:
      item.original_filename ||
      (item.input_source === "camera" ? "Camera recording" : "Uploaded video"),
    created_at: item.created_at,
    status: "completed",
    source_language: "Pakistan Sign Language",
    gloss_preview: item.text_en,
  };
}
