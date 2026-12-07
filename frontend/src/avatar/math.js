// Tiny dependency-free vector helpers (plain [x, y, z] arrays) so the motion
// logic can be unit-tested without WebGL or three.js.

export const v3 = (x = 0, y = 0, z = 0) => [x, y, z];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a) => Math.hypot(a[0], a[1], a[2]);
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const deg = (d) => (d * Math.PI) / 180;

export function normalize(a, fallback = [0, 1, 0]) {
  const l = length(a);
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [...fallback];
}

export const mid = (a, b) => scale(add(a, b), 0.5);

/** Angle between two vectors in radians. */
export function angleBetween(a, b) {
  return Math.acos(clamp(dot(normalize(a), normalize(b)), -1, 1));
}

/** Rotate vector v around unit axis by angle (Rodrigues). */
export function rotateAround(v, axis, angle) {
  const k = normalize(axis);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return add(add(scale(v, c), scale(cross(k, v), s)), scale(k, dot(k, v) * (1 - c)));
}

/** Normalized lerp between two directions (good enough for small steps). */
export function nlerpDir(a, b, t) {
  return normalize([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)], a);
}

/** Remove the component of v along unit axis n, then normalize. */
export function orthogonalize(v, n, fallback) {
  return normalize(sub(v, scale(n, dot(v, n))), fallback);
}

/** Express a camera-space vector in a body frame given its unit axes. */
export function toFrame(v, frame) {
  return [dot(v, frame.x), dot(v, frame.y), dot(v, frame.z)];
}
