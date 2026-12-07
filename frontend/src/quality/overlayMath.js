// Map normalised landmark coordinates (relative to the video's own pixels)
// to CSS pixels inside the displayed element, honouring object-fit and
// mirroring. Pure, so it can be unit-tested.

export function computeVideoRect({ boxWidth, boxHeight, videoWidth, videoHeight, fit = "cover" }) {
  if (!boxWidth || !boxHeight || !videoWidth || !videoHeight) {
    return { x: 0, y: 0, width: boxWidth || 0, height: boxHeight || 0, scale: 1 };
  }
  const sx = boxWidth / videoWidth;
  const sy = boxHeight / videoHeight;
  const scale = fit === "contain" ? Math.min(sx, sy) : fit === "fill" ? null : Math.max(sx, sy);
  if (scale === null) return { x: 0, y: 0, width: boxWidth, height: boxHeight, scale: 1 };
  const width = videoWidth * scale;
  const height = videoHeight * scale;
  return { x: (boxWidth - width) / 2, y: (boxHeight - height) / 2, width, height, scale };
}

export function mapPoint(point, rect, { boxWidth, mirror = false }) {
  let x = rect.x + point.x * rect.width;
  const y = rect.y + point.y * rect.height;
  if (mirror) x = boxWidth - x;
  return { x, y };
}

export function makeMapper(layout) {
  const rect = computeVideoRect(layout);
  return (point) => mapPoint(point, rect, layout);
}

/** Size a canvas for crisp drawing at the device pixel ratio. Returns true if resized. */
export function sizeCanvas(canvas, cssWidth, cssHeight, dpr = 1) {
  const ratio = Math.max(1, Math.min(dpr || 1, 3));
  const w = Math.max(1, Math.round(cssWidth * ratio));
  const h = Math.max(1, Math.round(cssHeight * ratio));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    return ratio;
  }
  return ratio;
}
