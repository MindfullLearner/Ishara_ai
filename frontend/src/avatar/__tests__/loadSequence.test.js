import { describe, expect, it } from "vitest";
import { loadSequence } from "../motion/loadSequence";
import { buildMotionFile } from "../motion/importPlan";

const frames = [
  { t: 0, dirs: { rightUpperArm: [0, -1, 0] }, hands: {}, head: null, face: {} },
  { t: 1, dirs: { rightUpperArm: [0, 1, 0] }, hands: {}, head: null, face: {} },
];

function fakeFetch(files) {
  return async (url) => {
    if (!(url in files)) return { ok: true, headers: { get: () => "text/html" }, json: async () => ({}) }; // dev-server fallback page
    return { ok: true, headers: { get: () => "application/json" }, json: async () => files[url] };
  };
}

const seq = {
  pauseSeconds: 0.8,
  lines: [
    { id: "line1", short: "Hello", motion: "/m/l1.json", placeholderDurationSeconds: 3, captions: { ur: "", roman: "", en: "Hello" } },
    { id: "line2", short: "Welcome", motion: "/m/l2.json", placeholderDurationSeconds: 4, captions: { ur: "", roman: "", en: "Welcome" } },
  ],
};

describe("loadSequence", () => {
  it("uses placeholders for missing motion files and shows the preview chip", async () => {
    const s = await loadSequence("/seq.json", fakeFetch({ "/seq.json": seq }));
    expect(s.pauseSeconds).toBe(0.8);
    expect(s.lines.map((l) => l.isPlaceholder)).toEqual([true, true]);
    expect(s.lines.every((l) => l.showPreviewChip)).toBe(true);
    expect(s.lines[1].clip.duration).toBe(4);
  });
  it("plays real motion but keeps the chip until verifiedBy is set", async () => {
    const unverified = buildMotionFile({ lineId: "line1", frames, fps: 30, consent: true, signer: "S-01" });
    const verified = { ...buildMotionFile({ lineId: "line2", frames, fps: 30, consent: true }), meta: { verifiedBy: "Signer S-01, 2026-12-10" } };
    const s = await loadSequence("/seq.json", fakeFetch({ "/seq.json": seq, "/m/l1.json": unverified, "/m/l2.json": verified }));
    expect(s.lines[0]).toMatchObject({ isPlaceholder: false, showPreviewChip: true });
    expect(s.lines[1]).toMatchObject({ isPlaceholder: false, showPreviewChip: false });
  });
});
