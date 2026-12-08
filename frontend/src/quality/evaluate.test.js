import { describe, expect, it } from "vitest";
import criteria from "./criteria";
import { evaluateClip, evaluateFrame, evaluateWindow } from "./evaluate";
import { framingStatus, liveHint, trackingLabel } from "./hints";

function pose(shiftY = 0) {
  const pts = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
  Object.entries({ 0: [0.5, 0.2], 11: [0.35, 0.4], 12: [0.65, 0.4], 13: [0.3, 0.6], 14: [0.7, 0.6], 15: [0.4, 0.55], 16: [0.6, 0.55] })
    .forEach(([i, [x, y]]) => { pts[i] = { x, y: Number(i) <= 14 ? y + shiftY : y, visibility: 1 }; });
  return pts;
}
const otherPerson = () => pose().map((p) => ({ ...p, x: p.x + 0.3 }));
const hand = (cx, side, score = 0.9) => ({
  score, side, points: Array.from({ length: 21 }, (_, i) => ({ x: cx + 0.025 * ((i % 5) - 2), y: 0.5 + 0.025 * (Math.floor(i / 5) - 2) })),
});
const good = () => ({ t: 0, poses: [pose()], hands: [hand(0.4, "left"), hand(0.6, "right")], brightness: 120, sharpness: 80 });
const META = { durationSeconds: 3, width: 1280, height: 720, fps: 30, readable: true };
const clip = (frames) => frames.map((f, i) => ({ ...f, t: i / 6 }));

describe("evaluateFrame (same rules as backend)", () => {
  it("passes a well framed signer", () => {
    expect(evaluateFrame(good(), criteria)).toMatchObject({ passed: true, handsInFrame: 2, people: 1 });
  });
  it("flags no person / multiple people", () => {
    expect(evaluateFrame({ ...good(), poses: [], hands: [] }, criteria).issues).toContain("NO_PERSON");
    expect(evaluateFrame({ ...good(), poses: [pose(), otherPerson()] }, criteria).issues).toContain("MULTIPLE_PEOPLE");
  });
  it("treats a duplicate pose of the same person as one person", () => {
    const dup = pose(); dup[11] = { ...dup[11], x: dup[11].x + 0.02 };
    expect(evaluateFrame({ ...good(), poses: [pose(), dup] }, criteria)).toMatchObject({ passed: true, people: 1 });
  });
  it("ignores a small ghost pose fitted to the hands", () => {
    const ghost = Array.from({ length: 33 }, (_, i) => ({ x: 0.62 + 0.001 * i, y: 0.8 + 0.002 * (i % 10), visibility: 0.8 }));
    expect(evaluateFrame({ ...good(), poses: [pose(), ghost] }, criteria).people).toBe(1);
  });
  it("flags a cut-off upper body", () => {
    expect(evaluateFrame({ ...good(), poses: [pose(-0.25)] }, criteria).issues).toContain("UPPER_BODY_CUT_OFF");
  });
  it("passes one-handed signing (the other hand resting out of view)", () => {
    expect(evaluateFrame({ ...good(), hands: [hand(0.6, "right")] }, criteria)).toMatchObject({ passed: true, handsInFrame: 1 });
  });
  it("passes two-handed signing", () => {
    expect(evaluateFrame(good(), criteria)).toMatchObject({ passed: true, handsInFrame: 2 });
  });
  it("reports which hand is cut off when no hand is fully in frame", () => {
    const v = evaluateFrame({ ...good(), hands: [hand(0.99, "right")] }, criteria);
    expect(v.issues).toContain("HANDS_CUT_OFF");
    expect(v.cutOffSides).toEqual(["right"]);
  });
  it("uses the pose wrist when a hand is missing outside the frame", () => {
    const p = pose(); p[16] = { x: 1.05, y: 0.5, visibility: 0.3 };
    const v = evaluateFrame({ ...good(), poses: [p], hands: [] }, criteria);
    expect(v.cutOffSides).toContain("right");
  });
  it("flags missing hands, lighting and blur", () => {
    expect(evaluateFrame({ ...good(), hands: [] }, criteria).issues).toContain("HANDS_NOT_VISIBLE");
    expect(evaluateFrame({ ...good(), brightness: 10 }, criteria).issues).toContain("TOO_DARK");
    expect(evaluateFrame({ ...good(), brightness: 250 }, criteria).issues).toContain("TOO_BRIGHT");
    expect(evaluateFrame({ ...good(), sharpness: 1 }, criteria).issues).toContain("TOO_BLURRY");
  });
  it("skips metrics that were not measured", () => {
    expect(evaluateFrame({ ...good(), brightness: null, sharpness: null }, criteria).passed).toBe(true);
  });
});

describe("evaluateClip", () => {
  it("passes a good clip", () => {
    const r = evaluateClip(META, clip(Array(18).fill(good())), criteria);
    expect(r).toMatchObject({ passed: true, score: 100, reasons: [] });
  });
  it("explains a failure with message and tip", () => {
    const bad = { ...good(), hands: [] };
    const r = evaluateClip(META, clip([...Array(6).fill(good()), ...Array(12).fill(bad)]), criteria);
    expect(r.passed).toBe(false);
    expect(r.reasons[0].code).toBe("HANDS_NOT_VISIBLE");
    expect(r.reasons[0].message.length).toBeGreaterThan(5);
    expect(r.reasons[0].tip.length).toBeGreaterThan(5);
  });
  it("forgives short hand gaps only", () => {
    const one = { ...good(), hands: [hand(0.4, "left")] };
    expect(evaluateClip(META, clip([...Array(4).fill(good()), one, one, ...Array(4).fill(good())]), criteria).passed).toBe(true);
    const none = { ...good(), hands: [] };
    expect(evaluateClip(META, clip([...Array(3).fill(good()), ...Array(6).fill(none), ...Array(3).fill(good())]), criteria).passed).toBe(false);
  });
  it("applies the 70% pass threshold", () => {
    const bad = { ...good(), poses: [pose(), otherPerson()] };
    expect(evaluateClip(META, clip([...Array(7).fill(good()), ...Array(3).fill(bad)]), criteria).passed).toBe(true);
    expect(evaluateClip(META, clip([...Array(6).fill(good()), ...Array(4).fill(bad)]), criteria).passed).toBe(false);
  });
  it("checks duration, resolution and readability", () => {
    expect(evaluateClip({ ...META, durationSeconds: 1 }, clip(Array(6).fill(good())), criteria).reasons[0].code).toBe("TOO_SHORT");
    expect(evaluateClip({ ...META, durationSeconds: 61 }, clip(Array(6).fill(good())), criteria).reasons[0].code).toBe("TOO_LONG");
    expect(evaluateClip({ ...META, width: 640, height: 360 }, clip(Array(12).fill(good())), criteria).reasons.map((r) => r.code)).toContain("LOW_RESOLUTION");
    expect(evaluateClip({ readable: false }, [], criteria).reasons[0].code).toBe("UNREADABLE");
  });
});

describe("live window + hints", () => {
  const entry = (time, frame) => ({ time, verdict: evaluateFrame(frame, criteria) });
  it("is ready (green) when most recent frames pass", () => {
    const entries = Array.from({ length: 10 }, (_, i) => entry(i * 100, good()));
    expect(evaluateWindow(entries, 900, criteria)).toMatchObject({ level: "good", ready: true });
  });
  it("is red with a hint when no hands are visible", () => {
    const entries = Array.from({ length: 10 }, (_, i) => entry(i * 100, { ...good(), hands: [] }));
    const s = evaluateWindow(entries, 900, criteria);
    expect(s.level).toBe("bad");
    expect(liveHint(s)).toBe("Keep your signing hand inside the frame.");
  });
  it("is amber and names the cut-off hand", () => {
    const entries = Array.from({ length: 10 }, (_, i) => entry(i * 100, { ...good(), hands: [hand(0.99, "right")] }));
    const s = evaluateWindow(entries, 900, criteria);
    expect(s.level).toBe("warn");
    expect(liveHint(s)).toBe("Move back a little, your right hand is cut off.");
  });
  it("before recording, resting hands are not a framing problem", () => {
    const entries = Array.from({ length: 10 }, (_, i) => entry(i * 100, { ...good(), hands: [] }));
    const s = framingStatus(evaluateWindow(entries, 900, criteria));
    expect(s).toMatchObject({ level: "good", ready: true, issue: null });
    expect(liveHint(s, { framingOnly: true })).toBe("Framing looks good. Press record when you’re ready.");
  });
  it("before recording, lighting problems are still reported", () => {
    const entries = Array.from({ length: 10 }, (_, i) => entry(i * 100, { ...good(), hands: [], brightness: 10 }));
    const s = framingStatus(evaluateWindow(entries, 900, criteria));
    expect(liveHint(s, { framingOnly: true })).toMatch(/dark/);
  });
  it("ignores stale frames", () => {
    expect(evaluateWindow([entry(0, good())], 5000, criteria).level).toBe("idle");
  });
  it("labels the tracking chip", () => {
    expect(trackingLabel(2, true)).toBe("Tracking: 2 hands");
    expect(trackingLabel(1, true)).toBe("Tracking: 1 hand");
    expect(trackingLabel(0, false)).toBe("Tracking off");
  });
});
