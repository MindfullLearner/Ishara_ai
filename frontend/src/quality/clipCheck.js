// Full check of a recorded/uploaded clip in the browser: seek through the
// video at the configured sample rate and run the same criteria as the backend.

import criteria from "./criteria";
import { evaluateClip } from "./evaluate";
import { measureVideoFrame } from "./imageMetrics";
import { loadLandmarkers, nextTimestamp } from "./mediapipe";
import { toObservation } from "./observation";

function waitFor(target, event, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error(`timeout waiting for ${event}`));
    }, timeoutMs);
    const onEvent = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("video error"));
    };
    function cleanup() {
      window.clearTimeout(timer);
      target.removeEventListener(event, onEvent);
      target.removeEventListener("error", onError);
    }
    target.addEventListener(event, onEvent, { once: true });
    target.addEventListener("error", onError, { once: true });
  });
}

async function resolveDuration(video) {
  if (Number.isFinite(video.duration) && video.duration > 0) return video.duration;
  // MediaRecorder WebM files often report Infinity until the end is reached.
  video.currentTime = 1e7;
  await waitFor(video, "seeked", 6000).catch(() => {});
  const duration = video.duration;
  video.currentTime = 0;
  await waitFor(video, "seeked").catch(() => {});
  return Number.isFinite(duration) ? duration : null;
}

/**
 * @returns {Promise<{result, observations}>}
 * Throws { code: "CHECK_UNAVAILABLE" } if MediaPipe can't load.
 */
export async function checkClip(blob, { onProgress, signal } = {}) {
  let landmarkers;
  try {
    landmarkers = await loadLandmarkers();
  } catch (error) {
    const err = new Error("Hand tracking could not load.");
    err.code = "CHECK_UNAVAILABLE";
    err.cause = error;
    throw err;
  }

  const url = URL.createObjectURL(blob);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;
  const canvas = document.createElement("canvas");

  try {
    try {
      await waitFor(video, "loadeddata", 8000);
    } catch {
      return { result: evaluateClip({ readable: false }, [], criteria), observations: [] };
    }
    const duration = await resolveDuration(video);
    const meta = {
      durationSeconds: duration,
      width: video.videoWidth,
      height: video.videoHeight,
      fps: null,
      readable: Boolean(video.videoWidth),
    };
    const step = 1 / criteria.sampling.framesPerSecond;
    const maxFrames = criteria.sampling.maxSampledFrames;
    // Always look at least at the first frame, so a very short clip reports
    // TOO_SHORT instead of UNREADABLE.
    const end = Math.max(0.001, Math.min(duration ?? 0, criteria.clip.maxDurationSeconds + 1));
    const observations = [];

    for (let t = 0; t < end && observations.length < maxFrames; t += step) {
      if (signal?.aborted) throw new DOMException("aborted", "AbortError");
      if (Math.abs(video.currentTime - t) > 0.001) {
        video.currentTime = t;
        await waitFor(video, "seeked").catch(() => {});
      }
      const { brightness, sharpness } = measureVideoFrame(video, canvas, criteria.frame.analysisWidth);
      const { hands, pose } = landmarkers.detect(video, nextTimestamp());
      observations.push(toObservation(hands, pose, { t: Math.round(t * 1000) / 1000, brightness, sharpness }));
      onProgress?.(Math.min(0.99, (t + step) / end));
    }
    onProgress?.(1);
    return { result: evaluateClip(meta, observations, criteria), observations };
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

/** Find the observation closest to a playback time (for the review overlay). */
export function observationAt(observations, time) {
  if (!observations?.length) return null;
  let lo = 0;
  let hi = observations.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (observations[mid].t < time) lo = mid + 1;
    else hi = mid;
  }
  const a = observations[Math.max(0, lo - 1)];
  const b = observations[lo];
  return Math.abs(a.t - time) <= Math.abs(b.t - time) ? a : b;
}
