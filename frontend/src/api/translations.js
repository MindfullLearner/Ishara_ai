import { API_BASE_URL, IS_DEMO_MODE } from "./config";
import { getAccessToken, logoutUser } from "./auth";

const DEMO_RESULTS = [
  ["Hello, how are you?", "ہیلو، آپ کیسے ہیں؟"],
  ["Thank you very much.", "آپ کا بہت شکریہ۔"],
  ["I need help, please.", "مجھے مدد چاہیے، براہِ مہربانی۔"],
];

function errorMessage(detail, fallback) {
  if (typeof detail === "string" && detail.trim()) return detail;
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
    throw error;
  }
  return data;
}

/** Upload a video (File) and get the translation back. */
export async function translateVideo(file, { inputSource, clipDuration } = {}) {
  if (IS_DEMO_MODE) {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    const [text_en, text_ur] = DEMO_RESULTS[file.size % DEMO_RESULTS.length];
    return {
      id: Date.now(),
      request_id: "DEMO-REQUEST",
      input_source: inputSource || "upload",
      original_filename: file.name,
      text_en,
      text_ur,
      confidence: 0.9,
      model_name: "mock-recognizer-demo",
      created_at: new Date().toISOString(),
    };
  }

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
  if (IS_DEMO_MODE) return Promise.resolve([]);
  return authorizedFetch(
    "/api/translations?limit=200",
    {},
    "Could not load your translation history."
  );
}

export function deleteMyTranslation(id) {
  if (IS_DEMO_MODE) return Promise.resolve(null);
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
