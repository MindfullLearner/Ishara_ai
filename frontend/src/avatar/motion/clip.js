// Sampling and blending of motion frames (pure).

import { lerp, nlerpDir } from "../math";

function mixDirs(a = {}, b = {}, w) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = a[k] ? nlerpDir(a[k], v, w) : v;
  return out;
}

function mixHands(a = {}, b = {}, w) {
  const out = { ...a };
  for (const [side, h] of Object.entries(b)) {
    out[side] = a[side] ? { fwd: nlerpDir(a[side].fwd, h.fwd, w), side: nlerpDir(a[side].side, h.side, w) } : h;
  }
  return out;
}

function mixNumbers(a = {}, b = {}, w) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = lerp(a[k] ?? 0, v, w);
  return out;
}

/** Blend frame a toward frame b by weight w (0 = a, 1 = b). Missing keys keep a. */
export function blendFrames(a, b, w) {
  if (!b || w <= 0) return a;
  if (!a || w >= 1) return { ...a, ...b, dirs: { ...a?.dirs, ...b.dirs }, hands: { ...a?.hands, ...b.hands }, face: { ...a?.face, ...b.face }, head: b.head || a?.head };
  return {
    t: a.t,
    dirs: mixDirs(a.dirs, b.dirs, w),
    hands: mixHands(a.hands, b.hands, w),
    head: b.head ? mixNumbers(a.head || { yaw: 0, pitch: 0, roll: 0 }, b.head, w) : a.head,
    face: mixNumbers(a.face, b.face, w),
  };
}

/** Frame at time t (seconds), interpolating neighbours. */
export function sampleClip(clip, t) {
  const frames = clip?.frames;
  if (!frames?.length) return null;
  if (t <= frames[0].t) return frames[0];
  const last = frames[frames.length - 1];
  if (t >= last.t) return last;
  let lo = 0;
  let hi = frames.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (frames[m].t <= t) lo = m;
    else hi = m;
  }
  const a = frames[lo];
  const b = frames[hi];
  const w = (t - a.t) / Math.max(1e-6, b.t - a.t);
  return { ...blendFrames(a, b, w), t };
}

export function clipDuration(clip) {
  if (!clip) return 0;
  if (Number.isFinite(clip.duration)) return clip.duration;
  const f = clip.frames;
  return f?.length ? f[f.length - 1].t : 0;
}
