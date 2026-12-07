// PLACEHOLDER motion only: a simple friendly wave and a small nod.
// This is NOT Pakistan Sign Language and is never labelled as such.
// Real signs come only from a real PSL signer via the import pipeline.

import { deg, normalize, rotateAround } from "../math";
import { fingerDirsFromCurls } from "./handShapes";
import { idleFrame } from "./idle";

const OPEN = { Thumb: [6, 6, 4], Index: [4, 4, 2], Middle: [4, 4, 2], Ring: [5, 5, 3], Little: [6, 6, 3] };

const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, x)));

/**
 * variant "wave": right hand up, palm to the viewer, gentle side-to-side wave, nod at the end.
 * variant "welcome": smaller two-beat wave plus a warm nod.
 */
export function makePlaceholderClip({ duration = 3, variant = "wave", fps = 30 } = {}) {
  const frames = [];
  const n = Math.max(2, Math.round(duration * fps));
  for (let i = 0; i <= n; i += 1) {
    const t = (i / n) * duration;
    const base = idleFrame(t, { amount: 0.6 });
    const raise = ease(t / 0.5) * (1 - ease((t - (duration - 0.55)) / 0.5));
    const waves = variant === "welcome" ? 2 : 3;
    const waveT = Math.max(0, (t - 0.45) / Math.max(0.1, duration - 1.2));
    const swing = waveT < 1 ? Math.sin(waveT * Math.PI * 2 * waves) * deg(variant === "welcome" ? 12 : 18) : 0;

    // Right arm (her right = -x): upper arm out and slightly forward, forearm up.
    const up = normalize([-0.5, -0.55, 0.45]);
    const fore = rotateAround(normalize([0.12, 0.97, 0.2]), [0, 0, 1], swing);
    const hand = { fwd: fore, side: normalize([1, 0, 0.1]) }; // palm toward the viewer
    const wave = { dirs: { rightUpperArm: up, rightLowerArm: fore, ...fingerDirsFromCurls("right", hand, OPEN, 10) }, hands: { right: hand } };

    const frame = {
      t,
      dirs: { ...base.dirs },
      hands: { ...base.hands },
      head: { ...base.head },
      face: { mouthSmileLeft: 0.75, mouthSmileRight: 0.75, cheekSquintLeft: 0.25, cheekSquintRight: 0.25 },
    };
    for (const [k, v] of Object.entries(wave.dirs)) frame.dirs[k] = normalize(base.dirs[k].map((c, j) => c + (v[j] - c) * raise));
    frame.hands.right = {
      fwd: normalize(base.hands.right.fwd.map((c, j) => c + (hand.fwd[j] - c) * raise)),
      side: normalize(base.hands.right.side.map((c, j) => c + (hand.side[j] - c) * raise)),
    };
    // Small nod near the end, slight head tilt while waving.
    const nodT = (t - (duration - 0.9)) / 0.6;
    const nod = nodT > 0 && nodT < 1 ? Math.sin(nodT * Math.PI) * deg(9) : 0;
    frame.head.pitch -= nod;
    frame.head.roll += deg(4) * raise;
    frames.push(frame);
  }
  return {
    id: `placeholder-${variant}`,
    placeholder: true,
    duration,
    fps,
    meta: { kind: "placeholder", note: "Generic wave and nod. Not a PSL sign.", verifiedBy: "" },
    frames,
  };
}
