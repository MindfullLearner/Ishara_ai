import { describe, expect, it } from "vitest";
import { computeVideoRect, makeMapper, mapPoint, sizeCanvas } from "./overlayMath";
import { createLandmarkSmoother, createTrail } from "./smoothing";
import { frameMetrics } from "./imageMetrics";
import { sideFromLabel, toObservation } from "./observation";

describe("computeVideoRect", () => {
  it("cover crops the wider video and centres it", () => {
    // 16:9 video in a 4:3 box -> scaled to box height, overflowing sideways.
    const r = computeVideoRect({ boxWidth: 400, boxHeight: 300, videoWidth: 1280, videoHeight: 720, fit: "cover" });
    expect(r.height).toBeCloseTo(300);
    expect(r.width).toBeCloseTo(533.33, 1);
    expect(r.x).toBeCloseTo(-66.67, 1);
    expect(r.y).toBe(0);
  });
  it("contain letterboxes", () => {
    const r = computeVideoRect({ boxWidth: 400, boxHeight: 300, videoWidth: 1280, videoHeight: 720, fit: "contain" });
    expect(r.width).toBeCloseTo(400);
    expect(r.height).toBeCloseTo(225);
    expect(r.y).toBeCloseTo(37.5);
  });
  it("handles a portrait (rotated phone) video", () => {
    const r = computeVideoRect({ boxWidth: 400, boxHeight: 300, videoWidth: 720, videoHeight: 1280, fit: "contain" });
    expect(r.height).toBeCloseTo(300);
    expect(r.x).toBeCloseTo((400 - 168.75) / 2);
  });
  it("returns the box when the video size is unknown", () => {
    expect(computeVideoRect({ boxWidth: 100, boxHeight: 50, videoWidth: 0, videoHeight: 0 })).toMatchObject({ width: 100, height: 50 });
  });
});

describe("mapPoint", () => {
  const layout = { boxWidth: 400, boxHeight: 300, videoWidth: 1280, videoHeight: 720, fit: "contain" };
  it("maps the centre to the centre", () => {
    expect(makeMapper(layout)({ x: 0.5, y: 0.5 })).toEqual({ x: 200, y: 150 });
  });
  it("mirrors horizontally around the box", () => {
    const rect = computeVideoRect(layout);
    const plain = mapPoint({ x: 0.1, y: 0.2 }, rect, layout);
    const mirrored = mapPoint({ x: 0.1, y: 0.2 }, rect, { ...layout, mirror: true });
    expect(mirrored.x).toBeCloseTo(400 - plain.x);
    expect(mirrored.y).toBeCloseTo(plain.y);
  });
  it("follows a resize", () => {
    const small = makeMapper(layout)({ x: 1, y: 1 });
    const big = makeMapper({ ...layout, boxWidth: 800, boxHeight: 600 })({ x: 1, y: 1 });
    expect(big.x).toBeCloseTo(small.x * 2);
    expect(big.y).toBeCloseTo(small.y * 2);
  });
});

describe("sizeCanvas", () => {
  it("scales the backing store by devicePixelRatio (capped at 3)", () => {
    const canvas = { width: 0, height: 0 };
    expect(sizeCanvas(canvas, 200, 100, 2)).toBe(2);
    expect(canvas).toEqual({ width: 400, height: 200 });
    sizeCanvas(canvas, 200, 100, 5);
    expect(canvas.width).toBe(600);
  });
});

describe("smoothing and trail", () => {
  it("low-pass filters points and resets on new keys", () => {
    const s = createLandmarkSmoother(0.5);
    s.smooth("left", [{ x: 0, y: 0 }]);
    expect(s.smooth("left", [{ x: 1, y: 1 }])[0]).toEqual({ x: 0.5, y: 0.5 });
    s.retain([]);
    expect(s.smooth("left", [{ x: 1, y: 1 }])[0]).toEqual({ x: 1, y: 1 });
  });
  it("keeps a bounded trail", () => {
    const t = createTrail(3);
    for (let i = 0; i < 5; i += 1) t.push("left", { x: i, y: 0 });
    expect(t.get("left").map((p) => p.x)).toEqual([2, 3, 4]);
  });
});

describe("frameMetrics", () => {
  it("measures brightness and finds a flat image blurry", () => {
    const data = new Uint8ClampedArray(10 * 10 * 4).fill(200);
    const m = frameMetrics(data, 10, 10);
    expect(m.brightness).toBeCloseTo(200);
    expect(m.sharpness).toBe(0);
  });
  it("finds a checkerboard sharp", () => {
    const data = new Uint8ClampedArray(10 * 10 * 4);
    for (let i = 0; i < 100; i += 1) data.fill(((i % 10) + Math.floor(i / 10)) % 2 ? 255 : 0, i * 4, i * 4 + 3);
    expect(frameMetrics(data, 10, 10).sharpness).toBeGreaterThan(1000);
  });
});

describe("observation", () => {
  it("maps MediaPipe handedness to the signer's real hand", () => {
    expect(sideFromLabel("Left")).toBe("left");
    expect(sideFromLabel("Right")).toBe("right");
    const obs = toObservation(
      { landmarks: [[{ x: 0.1, y: 0.2, z: 0 }]], handedness: [[{ categoryName: "Left", score: 0.9 }]] },
      { landmarks: [[{ x: 0.5, y: 0.5, visibility: 0.8 }]] },
      { t: 1 }
    );
    expect(obs.hands[0]).toEqual({ score: 0.9, side: "left", points: [{ x: 0.1, y: 0.2 }] });
    expect(obs.poses[0][0].visibility).toBe(0.8);
  });
});
