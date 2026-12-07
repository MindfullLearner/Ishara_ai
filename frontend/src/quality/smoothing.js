// Low-pass (exponential) smoothing per hand side, so the overlay doesn't jitter.
// alpha = weight of the PREVIOUS position (0 = no smoothing).

export function createLandmarkSmoother(alpha = 0.55) {
  let state = new Map();
  return {
    smooth(key, points) {
      const prev = state.get(key);
      if (!prev || prev.length !== points.length) {
        const copy = points.map((p) => ({ ...p }));
        state.set(key, copy);
        return copy;
      }
      const next = points.map((p, i) => ({
        ...p,
        x: prev[i].x * alpha + p.x * (1 - alpha),
        y: prev[i].y * alpha + p.y * (1 - alpha),
      }));
      state.set(key, next);
      return next;
    },
    /** Drop keys that weren't seen this frame (hand left the view). */
    retain(keys) {
      const keep = new Set(keys);
      state = new Map([...state].filter(([k]) => keep.has(k)));
    },
    reset() {
      state = new Map();
    },
  };
}

export function createTrail(maxLength = 12) {
  let points = new Map();
  return {
    push(key, point) {
      const list = points.get(key) || [];
      list.push({ ...point });
      while (list.length > maxLength) list.shift();
      points.set(key, list);
    },
    get(key) {
      return points.get(key) || [];
    },
    retain(keys) {
      const keep = new Set(keys);
      points = new Map([...points].filter(([k]) => keep.has(k)));
    },
    clear() {
      points = new Map();
    },
  };
}
