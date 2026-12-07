import { describe, expect, it } from "vitest";
import { BUILTIN_ASSETS, chooseAssets, countFrames, detectHeroAssets, probeUrl } from "./assets";
import { createBlinkSchedule } from "./blink";
import { idleLoopsActive, initialWaveState, waveReducer } from "./waveMachine";

function fakeFetch(files) {
  return async (url, opts) => {
    if (files[url] === undefined) return { ok: true, headers: { get: () => "text/html" }, json: async () => ({}) }; // SPA fallback
    return { ok: true, headers: { get: () => files[url].type }, json: async () => files[url].json };
  };
}
const img = { type: "image/webp" };

describe("asset detection", () => {
  it("treats the dev-server HTML fallback as missing", async () => {
    expect(await probeUrl("/avatar/hero/center.webp", fakeFetch({}))).toBe(false);
    expect(await probeUrl("/avatar/hero/center.webp", fakeFetch({ "/avatar/hero/center.webp": img }))).toBe(true);
  });
  it("has a built-in character that always waves and blinks", () => {
    expect(BUILTIN_ASSETS).toMatchObject({ builtin: true, wave: { type: "builtin" } });
  });
  it("returns no image assets without center.* (built-in character stays)", async () => {
    const r = await detectHeroAssets({ fetchImpl: fakeFetch({ "/avatar/hero/wave.mp4": { type: "video/mp4" } }), canPlayType: () => "probably" });
    expect(r.assets).toBeNull();
  });
  it("prefers transparent WebM, then frames, then green-screen MP4", () => {
    const found = { center: "c", webm: "w.webm", mp4: "w.mp4", frames: { pattern: "f_%04d.webp", count: 40 } };
    expect(chooseAssets(found, { webmAlpha: true }).wave.type).toBe("webm");
    expect(chooseAssets(found, { webmAlpha: false }).wave.type).toBe("frames");
    expect(chooseAssets({ center: "c", mp4: "w.mp4" }, { webmAlpha: false }).wave).toMatchObject({ type: "mp4-key", key: { color: "#00ff00" } });
    expect(chooseAssets({ center: "c" }, { webmAlpha: true }).wave).toBeNull();
    expect(chooseAssets({ center: null }, { webmAlpha: true })).toBeNull();
  });
  it("finds center/blink in avif > webp > png order and the wave video", async () => {
    const files = {
      "/avatar/hero/center.png": { type: "image/png" },
      "/avatar/hero/center.webp": img,
      "/avatar/hero/blink.webp": img,
      "/avatar/hero/wave.mp4": { type: "video/mp4" },
    };
    const r = await detectHeroAssets({ fetchImpl: fakeFetch(files), canPlayType: () => "" });
    expect(r.assets).toMatchObject({ center: "/avatar/hero/center.webp", blink: "/avatar/hero/blink.webp", wave: { type: "mp4-key" } });
  });
  it("counts a PNG/WebP frame sequence with few requests", async () => {
    const seen = new Set();
    const exists = async (u) => {
      seen.add(u);
      const n = Number(u.match(/(\d{4})/)[1]);
      return n <= 37;
    };
    expect(await countFrames("/f_%04d.webp", exists)).toBe(37);
    expect(seen.size).toBeLessThan(15);
    expect(await countFrames("/f_%04d.webp", async () => false)).toBe(0);
  });
});

describe("wave state machine", () => {
  const base = () => waveReducer(initialWaveState({ reduced: false }), { type: "assets", hasWave: true });
  it("waves once on first view, then idles", () => {
    let s = waveReducer(base(), { type: "visible", value: true });
    expect(s).toMatchObject({ mode: "waving", played: true, paused: false });
    s = waveReducer(s, { type: "ended" });
    expect(s.mode).toBe("idle");
    s = waveReducer(waveReducer(s, { type: "visible", value: false }), { type: "visible", value: true });
    expect(s.mode).toBe("idle"); // no second autoplay
  });
  it("replays on click/tap/Enter", () => {
    let s = waveReducer(waveReducer(base(), { type: "visible", value: true }), { type: "ended" });
    s = waveReducer(s, { type: "replay" });
    expect(s).toMatchObject({ mode: "waving", plays: 2 });
  });
  it("reduced motion: static pose, no autoplay, but an explicit replay works", () => {
    let s = waveReducer(initialWaveState({ reduced: true }), { type: "assets", hasWave: true });
    s = waveReducer(s, { type: "visible", value: true });
    expect(s.mode).toBe("static");
    expect(idleLoopsActive(s)).toBe(false);
    s = waveReducer(s, { type: "replay" });
    expect(s.mode).toBe("waving");
    expect(waveReducer(s, { type: "ended" }).mode).toBe("static");
  });
  it("pauses when the tab is hidden and does not autoplay into a hidden tab", () => {
    let s = waveReducer(base(), { type: "tab", hidden: true });
    s = waveReducer(s, { type: "visible", value: true });
    expect(s).toMatchObject({ mode: "idle", paused: true, played: false });
    s = waveReducer(s, { type: "tab", hidden: false });
    expect(s.paused).toBe(false);
    expect(idleLoopsActive(s)).toBe(true);
  });
  it("leaves the waving state when new images arrive (never a hidden still image)", () => {
    let s = waveReducer(base(), { type: "visible", value: true });
    expect(s.mode).toBe("waving");
    s = waveReducer(s, { type: "assets", hasWave: false, restart: true });
    expect(s.mode).toBe("idle");
    s = waveReducer(waveReducer(base(), { type: "visible", value: true }), { type: "assets", hasWave: true, restart: true });
    expect(s.mode).toBe("idle");
  });
  it("does nothing on replay when no wave asset exists", () => {
    const s = initialWaveState({});
    expect(waveReducer(s, { type: "replay" })).toBe(s);
  });
});

describe("blink timing", () => {
  it("blinks every few seconds for a short moment", () => {
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const b = createBlinkSchedule(rand, 0);
    const closedAt = [];
    let runStart = -1;
    const durations = [];
    for (let t = 0; t < 60000; t += 10) {
      const c = b.closed(t);
      if (c && runStart < 0) runStart = t;
      if (!c && runStart >= 0) {
        durations.push(t - runStart);
        closedAt.push(runStart);
        runStart = -1;
      }
    }
    expect(closedAt.length).toBeGreaterThan(8);
    expect(closedAt.length).toBeLessThan(26);
    expect(Math.max(...durations)).toBeLessThan(200);
    expect(Math.min(...durations)).toBeGreaterThan(90);
    const gaps = closedAt.slice(1).map((t, i) => t - closedAt[i]).filter((g) => g > 1000);
    expect(Math.min(...gaps)).toBeGreaterThan(2500);
  });
});
