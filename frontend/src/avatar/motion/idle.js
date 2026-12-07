// Idle life: relaxed resting pose with breathing and a little sway, plus a
// natural blink scheduler. Not a sign — just how a person stands.

import { normalize } from "../math";
import { fingerDirsFromCurls } from "./handShapes";

const RELAXED = { Thumb: [10, 12, 10], Index: [16, 20, 12], Middle: [20, 24, 14], Ring: [24, 26, 16], Little: [28, 28, 18] };

/** Hands resting together-ish in front of the waist. */
export function idleFrame(time = 0, { amount = 1 } = {}) {
  const breath = Math.sin(time * 1.6) * 0.012 * amount;
  const sway = Math.sin(time * 0.45) * 0.02 * amount;
  const frame = { t: time, dirs: {}, hands: {}, head: null, face: {} };
  for (const side of ["left", "right"]) {
    const s = side === "left" ? 1 : -1; // +x is the avatar's left
    frame.dirs[`${side}UpperArm`] = normalize([0.16 * s, -0.98 + breath, 0.12]);
    frame.dirs[`${side}LowerArm`] = normalize([-0.38 * s, -0.42, 0.82]);
    const hand = { fwd: normalize([-0.55 * s, -0.25, 0.8]), side: normalize([0, 1, 0.15]) };
    frame.hands[side] = hand;
    Object.assign(frame.dirs, fingerDirsFromCurls(side, hand, RELAXED));
  }
  frame.head = { yaw: sway, pitch: -0.02 + breath * 0.8, roll: Math.sin(time * 0.33) * 0.015 * amount };
  return frame;
}

/** Natural blinking: every 2.5–6 s, ~150 ms, occasional double blink. */
export function createBlinker(random = Math.random) {
  let next = 1.2 + random() * 2;
  let start = -1;
  let double = false;
  const DUR = 0.16;
  return function blink(t) {
    if (start < 0 && t >= next) {
      start = t;
      double = random() < 0.15;
    }
    if (start >= 0) {
      const e = t - start;
      const total = double ? DUR * 2.4 : DUR;
      if (e >= total) {
        start = -1;
        next = t + 2.5 + random() * 3.5;
        return 0;
      }
      const local = double && e > DUR * 1.4 ? e - DUR * 1.4 : e;
      if (local > DUR) return 0;
      return Math.sin((local / DUR) * Math.PI);
    }
    return 0;
  };
}
