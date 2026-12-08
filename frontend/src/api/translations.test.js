import { afterEach, describe, expect, it, vi } from "vitest";
import { toHistoryRecord, translateVideo } from "./translations";

describe("toHistoryRecord", () => {
  it("maps an API translation to a history row", () => {
    const row = toHistoryRecord({
      id: 7,
      original_filename: "hello.mp4",
      input_source: "upload",
      created_at: "2026-12-01T10:00:00Z",
      text_en: "Hello",
    });
    expect(row).toMatchObject({
      id: 7,
      source: "hello.mp4",
      status: "completed",
      gloss_preview: "Hello",
    });
  });

  it("falls back to a readable name for camera clips", () => {
    expect(toHistoryRecord({ id: 1, input_source: "camera" }).source).toBe(
      "Camera recording"
    );
  });
});

describe("translateVideo", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubSession(token) {
    const store = new Map(token ? [["ishara_access_token", token]] : []);
    vi.stubGlobal("sessionStorage", {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, value),
      removeItem: (key) => store.delete(key),
    });
  }

  it("posts the clip to the real /api/translate endpoint with the session token", async () => {
    stubSession("token-123");
    const apiResult = { id: 9, text_en: "Hello", text_ur: "ہیلو", input_source: "camera" };
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => apiResult }));
    vi.stubGlobal("fetch", fetchMock);

    const file = new File([new Uint8Array(10)], "clip.webm", { type: "video/webm" });
    const result = await translateVideo(file, { inputSource: "camera", clipDuration: 4.4 });

    expect(result).toEqual(apiResult);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("http://api.test/api/translate?input_source=camera&clip_duration_seconds=4");
    expect(options.method).toBe("POST");
    expect(options.headers.Authorization).toBe("Bearer token-123");
    expect(options.body.get("file")).toBeInstanceOf(File);
  });

  it("refuses to call the API without a session", async () => {
    stubSession(null);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const file = new File([new Uint8Array(1)], "clip.webm", { type: "video/webm" });
    await expect(translateVideo(file)).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("passes the recognizer-unavailable code through so pages can show 'video received'", async () => {
    stubSession("token-123");
    const detail = { code: "RECOGNIZER_UNAVAILABLE", message: "Model not connected." };
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 503, json: async () => ({ detail }) })));
    const file = new File([new Uint8Array(1)], "clip.webm", { type: "video/webm" });
    await expect(translateVideo(file)).rejects.toMatchObject({
      status: 503,
      code: "RECOGNIZER_UNAVAILABLE",
      message: "Model not connected.",
    });
  });
});
