import { describe, expect, it } from "vitest";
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

describe("translateVideo (demo mode)", () => {
  it("returns English and Urdu text without a backend", async () => {
    const file = new File([new Uint8Array(10)], "clip.webm", {
      type: "video/webm",
    });
    const result = await translateVideo(file, { inputSource: "camera" });
    expect(result.text_en).toBeTruthy();
    expect(result.text_ur).toBeTruthy();
    expect(result.input_source).toBe("camera");
  });
});
