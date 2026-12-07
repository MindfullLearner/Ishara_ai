// Detect which hero-avatar files exist in /avatar/hero/ and pick the best
// wave format the browser can play. Without center.* the built-in vector
// character (HeroCharacter.jsx) is shown instead.

export const HERO_ASSET_BASE = "/avatar/hero/";

/** Built-in vector character, used until real images exist in /avatar/hero/. */
export const BUILTIN_ASSETS = { builtin: true, center: null, blink: true, wave: { type: "builtin" } };

const IMAGE_EXTS = ["avif", "webp", "png"];

/** True if a URL really exists (Vite's SPA fallback returns index.html with 200). */
export async function probeUrl(url, fetchImpl = fetch) {
  try {
    const res = await fetchImpl(url, { method: "HEAD", cache: "no-cache" });
    if (!res.ok) return false;
    const type = (res.headers.get("content-type") || "").toLowerCase();
    return !type.includes("text/html");
  } catch {
    return false;
  }
}

/** Count frames wave/frame_0001.webp ... with a few requests (exponential + binary search). */
export async function countFrames(pattern, exists, max = 600) {
  const url = (i) => pattern.replace("%04d", String(i).padStart(4, "0"));
  if (!(await exists(url(1)))) return 0;
  let lo = 1;
  let hi = 2;
  while (hi <= max && (await exists(url(hi)))) {
    lo = hi;
    hi *= 2;
  }
  hi = Math.min(hi, max + 1);
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (await exists(url(mid))) lo = mid;
    else hi = mid;
  }
  return lo;
}

/**
 * Pure decision: given what exists and what the browser can play, choose assets.
 * found: { center, blink, webm, mp4, frames: { pattern, count } | null, manifest }
 * caps:  { webmAlpha: boolean }
 * Returns null when the character cannot be shown (no center image).
 */
export function chooseAssets(found, caps) {
  if (!found?.center) return null;
  const m = found.manifest || {};
  let wave = null;
  if (found.webm && caps.webmAlpha) wave = { type: "webm", src: found.webm };
  else if (found.frames?.count > 1) wave = { type: "frames", pattern: found.frames.pattern, count: found.frames.count, fps: m.fps || 24 };
  else if (found.mp4) wave = { type: "mp4-key", src: found.mp4, key: { color: "#00ff00", similarity: 0.32, smoothness: 0.1, spill: 0.7, ...(m.key || {}) } };
  return { center: found.center, blink: found.blink || null, wave };
}

/** Probe the folder (and optional manifest.json) for the hero avatar files. */
export async function detectHeroAssets({ base = HERO_ASSET_BASE, fetchImpl = fetch, canPlayType } = {}) {
  const exists = (url) => probeUrl(url, fetchImpl);
  let manifest = null;
  if (await exists(`${base}manifest.json`)) {
    try {
      manifest = await (await fetchImpl(`${base}manifest.json`)).json();
    } catch {
      manifest = null;
    }
  }
  const firstImage = async (name) => {
    if (manifest?.[name]) return (await exists(base + manifest[name])) ? base + manifest[name] : null;
    for (const ext of IMAGE_EXTS) if (await exists(`${base}${name}.${ext}`)) return `${base}${name}.${ext}`;
    return null;
  };
  const center = await firstImage("center");
  if (!center) return { assets: null, found: { center: null }, manifest };
  const [blink, webm, mp4] = await Promise.all([
    firstImage("blink"),
    exists(`${base}wave.webm`).then((ok) => (ok ? `${base}wave.webm` : null)),
    exists(`${base}wave.mp4`).then((ok) => (ok ? `${base}wave.mp4` : null)),
  ]);
  let frames = null;
  for (const ext of ["webp", "png", "avif"]) {
    const pattern = `${base}wave/frame_%04d.${ext}`;
    const count = await countFrames(pattern, exists);
    if (count > 1) {
      frames = { pattern, count };
      break;
    }
  }
  const play = canPlayType || ((t) => document.createElement("video").canPlayType(t));
  // Transparent WebM needs VP9/VP8 alpha: Chrome, Edge, Firefox. Safari can't, so it uses frames/mp4.
  const isSafari = typeof navigator !== "undefined" && /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent);
  const caps = { webmAlpha: !isSafari && Boolean(play('video/webm; codecs="vp9"') || play('video/webm; codecs="vp8"')) };
  const found = { center, blink, webm, mp4, frames, manifest };
  return { assets: chooseAssets(found, caps), found, manifest };
}
