// Brightness (mean luminance) and sharpness (4-neighbour Laplacian variance)
// from RGBA pixels. Same formula as backend/quality/worker.py gray_metrics().

export function grayFromRgba(data, width, height) {
  const gray = new Float32Array(width * height);
  for (let i = 0, p = 0; i < gray.length; i += 1, p += 4) {
    gray[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }
  return gray;
}

export function frameMetrics(data, width, height) {
  const gray = grayFromRgba(data, width, height);
  let sum = 0;
  for (let i = 0; i < gray.length; i += 1) sum += gray[i];
  const brightness = gray.length ? sum / gray.length : 0;
  if (width < 3 || height < 3) return { brightness, sharpness: 0 };
  let n = 0;
  let mean = 0;
  let m2 = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      const lap = gray[i - width] + gray[i + width] + gray[i - 1] + gray[i + 1] - 4 * gray[i];
      n += 1;
      const delta = lap - mean;
      mean += delta / n;
      m2 += delta * (lap - mean);
    }
  }
  return { brightness, sharpness: n ? m2 / n : 0 };
}

/** Draw the current video frame small and measure it. */
export function measureVideoFrame(video, canvas, analysisWidth = 160) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return { brightness: null, sharpness: null };
  const w = Math.min(analysisWidth, vw);
  const h = Math.max(1, Math.round((vh * w) / vw));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(video, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  return frameMetrics(data, w, h);
}
