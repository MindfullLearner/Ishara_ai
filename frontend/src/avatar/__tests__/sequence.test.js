import { describe, expect, it } from "vitest";
import { activeWordIndex, captionLineIndex, isUnverifiedMotion } from "../motion/captions";
import { blendFrames, sampleClip } from "../motion/clip";
import { makePlaceholderClip } from "../motion/placeholder";
import { createSequencer } from "../motion/sequencer";

const lines = [{ id: "line1", duration: 2 }, { id: "line2", duration: 3 }];

describe("sequencer", () => {
  it("plays line 1, pauses, plays line 2, then returns to idle", () => {
    const s = createSequencer({ lines, pauseSeconds: 1, blendSeconds: 0.25 });
    s.playAll();
    expect(s.state).toMatchObject({ phase: "line", index: 0 });
    s.tick(2.1);
    expect(s.state).toMatchObject({ phase: "pause", index: 0 });
    s.tick(1);
    expect(s.state).toMatchObject({ phase: "line", index: 1 });
    s.tick(3.2);
    expect(s.state).toMatchObject({ status: "idle", phase: "idle", played: 1 });
  });
  it("blends in and out of each line and is 0 during the pause", () => {
    const s = createSequencer({ lines, pauseSeconds: 1, blendSeconds: 0.5 });
    s.playAll();
    expect(s.state.weight).toBe(0);
    s.tick(0.25);
    expect(s.state.weight).toBeCloseTo(0.5);
    s.tick(0.75);
    expect(s.state.weight).toBe(1);
    s.tick(0.75);
    expect(s.state.weight).toBeCloseTo(0.5);
    s.tick(0.5);
    expect(s.state.phase).toBe("pause");
    expect(s.state.weight).toBe(0);
  });
  it("jumps to a line, replays from the start and honours speed", () => {
    const s = createSequencer({ lines, pauseSeconds: 1 });
    s.jumpTo(1);
    expect(s.state).toMatchObject({ phase: "line", index: 1, lineTime: 0 });
    s.setSpeed(0.5);
    s.tick(2);
    expect(s.state.lineTime).toBeCloseTo(1);
    s.replay();
    expect(s.state).toMatchObject({ index: 0, lineTime: 0 });
    s.jumpTo(5);
    expect(s.state.index).toBe(0);
  });
  it("handles a big tick spanning several phases", () => {
    const s = createSequencer({ lines, pauseSeconds: 1 });
    s.playAll();
    s.tick(4);
    expect(s.state).toMatchObject({ phase: "line", index: 1 });
    expect(s.state.lineTime).toBeCloseTo(1);
  });
});

describe("captions and the preview chip", () => {
  it("highlights the word being signed when timings exist", () => {
    const words = [{ text: "Assalam-o-Alaikum", start: 0, end: 1.2 }, { text: "aap kaise hain", start: 1.2, end: 2.5 }];
    expect(activeWordIndex(words, 0.5)).toBe(0);
    expect(activeWordIndex(words, 1.5)).toBe(1);
    expect(activeWordIndex(words, 3)).toBe(-1);
    expect(activeWordIndex([], 1)).toBe(-1);
  });
  it("shows the current line's captions", () => {
    expect(captionLineIndex({ index: -1 })).toBe(0);
    expect(captionLineIndex({ index: 1 })).toBe(1);
  });
  it("keeps the preview chip until verifiedBy is filled in", () => {
    expect(isUnverifiedMotion(null)).toBe(true);
    expect(isUnverifiedMotion({ meta: {} })).toBe(true);
    expect(isUnverifiedMotion({ meta: { verifiedBy: "   " } })).toBe(true);
    expect(isUnverifiedMotion({ meta: { verifiedBy: "Sana (PSL signer), 2026-12-10" } })).toBe(false);
    expect(isUnverifiedMotion(makePlaceholderClip({ duration: 2 }))).toBe(true);
  });
});

describe("clips", () => {
  it("placeholder clips are clearly marked and never verified", () => {
    const c = makePlaceholderClip({ duration: 3, variant: "wave" });
    expect(c.placeholder).toBe(true);
    expect(c.meta.verifiedBy).toBe("");
    expect(c.frames.at(-1).t).toBeCloseTo(3);
    expect(c.meta.note).toMatch(/Not a PSL sign/);
  });
  it("interpolates between frames and blends frames", () => {
    const clip = { frames: [{ t: 0, dirs: { a: [1, 0, 0] }, face: { jawOpen: 0 } }, { t: 1, dirs: { a: [0, 1, 0] }, face: { jawOpen: 1 } }] };
    const mid = sampleClip(clip, 0.5);
    expect(mid.face.jawOpen).toBeCloseTo(0.5);
    expect(mid.dirs.a[0]).toBeCloseTo(Math.SQRT1_2);
    expect(blendFrames(clip.frames[0], clip.frames[1], 0)).toBe(clip.frames[0]);
  });
});
