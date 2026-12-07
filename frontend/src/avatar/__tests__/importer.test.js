import { describe, expect, it } from "vitest";
import { buildMotionFile, fillGaps, planSegments, sampleTimes, validateMotionFile } from "../motion/importPlan";

describe("import planning", () => {
  it("accepts one video with two marked lines", () => {
    const r = planSegments({ mode: "single", videoDuration: 12, ranges: [{ lineId: "line2", start: 6, end: 11 }, { lineId: "line1", start: 1, end: 5 }] });
    expect(r.errors).toEqual([]);
    expect(r.segments.map((s) => s.lineId)).toEqual(["line1", "line2"]);
    expect(r.segments.every((s) => s.videoIndex === 0)).toBe(true);
  });
  it("rejects overlapping, reversed or out-of-range marks", () => {
    expect(planSegments({ mode: "single", videoDuration: 10, ranges: [{ lineId: "line1", start: 1, end: 6 }, { lineId: "line2", start: 5, end: 9 }] }).errors[0]).toMatch(/overlaps/);
    expect(planSegments({ mode: "single", videoDuration: 10, ranges: [{ lineId: "line1", start: 4, end: 2 }] }).errors[0]).toMatch(/after start/);
    expect(planSegments({ mode: "single", videoDuration: 10, ranges: [{ lineId: "line1", start: 8, end: 12 }] }).errors[0]).toMatch(/outside/);
  });
  it("accepts two separate videos", () => {
    const r = planSegments({ mode: "separate", videos: [{ lineId: "line1", duration: 4 }, { lineId: "line2", duration: 6, start: 0.5 }] });
    expect(r.errors).toEqual([]);
    expect(r.segments).toEqual([
      { lineId: "line1", videoIndex: 0, start: 0, end: 4 },
      { lineId: "line2", videoIndex: 1, start: 0.5, end: 6 },
    ]);
  });
  it("samples times relative to the segment start", () => {
    const ts = sampleTimes({ start: 2, end: 3 }, 10);
    expect(ts[0]).toEqual({ videoTime: 2, t: 0 });
    expect(ts.at(-1).t).toBeCloseTo(1);
  });
});

describe("motion files", () => {
  const frames = [
    { t: 0, dirs: { rightUpperArm: [0, -1, 0], rightIndex1: [0, 1, 0] }, hands: { right: { fwd: [0, 1, 0], side: [1, 0, 0] } }, head: { yaw: 0, pitch: 0, roll: 0 }, face: {} },
    { t: 0.1, dirs: { rightUpperArm: [0, -1, 0] }, hands: {}, head: null, face: {} },
    { t: 0.2, dirs: { rightUpperArm: [0, -1, 0] }, hands: {}, head: null, face: {} },
  ];
  it("holds a lost hand for a short gap only", () => {
    const filled = fillGaps(frames, 1);
    expect(filled[1].hands.right).toBeTruthy();
    expect(filled[1].dirs.rightIndex1).toEqual([0, 1, 0]);
    expect(filled[2].hands.right).toBeUndefined();
  });
  it("needs consent and always leaves verifiedBy empty", () => {
    expect(() => buildMotionFile({ lineId: "line1", frames, fps: 10, consent: false })).toThrow(/consent/);
    const json = buildMotionFile({ lineId: "line1", frames, fps: 10, consent: true, signer: "S-01", recordedOn: "2026-12-07" });
    expect(json.meta.verifiedBy).toBe("");
    expect(json.meta.signer).toBe("S-01");
    expect(validateMotionFile(json)).toEqual([]);
    expect(validateMotionFile({ format: "x" }).length).toBeGreaterThan(0);
  });
});
