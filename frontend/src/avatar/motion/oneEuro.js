// One Euro filter (Casiez et al.): smooths jitter, keeps fast moves responsive.

function alpha(cutoff, dt) {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
}

export function createOneEuro({ minCutoff = 1.2, beta = 0.02, dCutoff = 1 } = {}) {
  let prev = null;
  let prevD = 0;
  let prevT = null;
  return function filter(x, t) {
    if (prev === null) {
      prev = x;
      prevT = t;
      return x;
    }
    const dt = Math.max(1e-3, t - prevT);
    const d = (x - prev) / dt;
    const dHat = prevD + alpha(dCutoff, dt) * (d - prevD);
    const cutoff = minCutoff + beta * Math.abs(dHat);
    const xHat = prev + alpha(cutoff, dt) * (x - prev);
    prev = xHat;
    prevD = dHat;
    prevT = t;
    return xHat;
  };
}

/** Smooth every numeric channel of a list of motion frames; re-normalize directions. */
export function smoothFrames(frames, opts) {
  const filters = new Map();
  const f = (key, value, t) => {
    if (!filters.has(key)) filters.set(key, createOneEuro(opts));
    return filters.get(key)(value, t);
  };
  const norm = (v) => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  return frames.map((frame) => {
    const t = frame.t;
    const out = { ...frame, dirs: {}, hands: {}, face: {} };
    for (const [k, v] of Object.entries(frame.dirs || {})) out.dirs[k] = norm(v.map((c, i) => f(`d.${k}.${i}`, c, t)));
    for (const [side, h] of Object.entries(frame.hands || {})) {
      out.hands[side] = {
        fwd: norm(h.fwd.map((c, i) => f(`h.${side}.f.${i}`, c, t))),
        side: norm(h.side.map((c, i) => f(`h.${side}.s.${i}`, c, t))),
      };
    }
    if (frame.head) {
      out.head = {};
      for (const [k, v] of Object.entries(frame.head)) out.head[k] = f(`head.${k}`, v, t);
    }
    for (const [k, v] of Object.entries(frame.face || {})) out.face[k] = Math.min(1, Math.max(0, f(`face.${k}`, v, t)));
    return out;
  });
}
