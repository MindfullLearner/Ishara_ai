import { useEffect, useRef, useState } from "react";
import criteria from "./criteria";
import { drawScene } from "./draw";
import { evaluateFrame, evaluateWindow } from "./evaluate";
import { measureVideoFrame } from "./imageMetrics";
import { isMobileDevice, loadLandmarkers, nextTimestamp } from "./mediapipe";
import { toObservation } from "./observation";
import { observationAt } from "./clipCheck";
import { sizeCanvas } from "./overlayMath";
import { createLandmarkSmoother, createTrail } from "./smoothing";

const IDLE = { level: "idle", ready: false, ratio: 0, issue: null, issues: [], cutOffSides: [], handsInFrame: 0 };

function sameStatus(a, b) {
  return (
    a.level === b.level &&
    a.ready === b.ready &&
    a.issue === b.issue &&
    (a.issues || []).join() === (b.issues || []).join() &&
    a.handsInFrame === b.handsInFrame &&
    a.cutOffSides.join() === b.cutOffSides.join()
  );
}

function layoutFor(video, canvas, mirror) {
  const boxWidth = canvas.clientWidth;
  const boxHeight = canvas.clientHeight;
  const fit = (typeof window !== "undefined" && window.getComputedStyle(video).objectFit) || "cover";
  return { boxWidth, boxHeight, videoWidth: video.videoWidth, videoHeight: video.videoHeight, fit, mirror };
}

function prepareCanvas(canvas) {
  const dpr = sizeCanvas(canvas, canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio || 1);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function scheduleFrame(video, cb, fallbackMs = 120) {
  // requestVideoFrameCallback (or rAF) normally drives the loop; a timer backs
  // it up because some browsers/embedded views stop firing them while the
  // video still plays. Whichever fires first wins.
  let done = false;
  let frameId = null;
  let usedVfc = false;
  const run = (now) => {
    if (done) return;
    done = true;
    window.clearTimeout(timer);
    if (frameId !== null) {
      if (usedVfc) video.cancelVideoFrameCallback?.(frameId);
      else window.cancelAnimationFrame(frameId);
    }
    cb(typeof now === "number" ? now : performance.now());
  };
  if (video && typeof video.requestVideoFrameCallback === "function") {
    usedVfc = true;
    frameId = video.requestVideoFrameCallback((now) => run(now));
  } else {
    frameId = window.requestAnimationFrame(run);
  }
  const timer = window.setTimeout(() => run(performance.now()), fallbackMs);
  return () => {
    done = true;
    window.clearTimeout(timer);
    if (frameId !== null) {
      if (usedVfc) video.cancelVideoFrameCallback?.(frameId);
      else window.cancelAnimationFrame(frameId);
    }
  };
}

/**
 * Live hand/pose tracking on a <video> showing the camera.
 * Detection result drives both the guidance status and the overlay canvas.
 * The overlay is a separate <canvas>; it never touches the MediaStream.
 */
export function useHandTracking({ videoRef, canvasRef, active, overlay = true, trail = false, mirror = false, reduced = false }) {
  const [status, setStatus] = useState(IDLE);
  const [available, setAvailable] = useState(null); // null = loading, false = failed
  const [delegate, setDelegate] = useState(null);
  const opts = useRef({ overlay, trail, mirror, reduced });
  opts.current = { overlay, trail, mirror, reduced };

  useEffect(() => {
    if (!active) {
      setStatus(IDLE);
      return undefined;
    }
    let stopped = false;
    let cancel = () => {};
    const entries = [];
    const smoother = createLandmarkSmoother(criteria.live.smoothing);
    const trails = createTrail(criteria.live.trailLength);
    const metricsCanvas = document.createElement("canvas");
    const fps = isMobileDevice() ? criteria.live.detectionFpsMobile : criteria.live.detectionFpsDesktop;
    const minInterval = 1000 / fps;
    let last = 0;
    let frame = 0;
    let brightness = null;
    let current = IDLE;

    loadLandmarkers()
      .then((landmarkers) => {
        if (stopped) return;
        setAvailable(true);
        setDelegate(landmarkers.delegate);

        const tick = (now) => {
          if (stopped) return;
          const video = videoRef.current;
          cancel = scheduleFrame(video, tick);
          if (document.hidden || !video || video.readyState < 2 || !video.videoWidth) return;
          if (now - last < minInterval) return;
          last = now;
          frame += 1;

          if (frame % 3 === 1) brightness = measureVideoFrame(video, metricsCanvas, criteria.frame.analysisWidth).brightness;
          let result;
          try {
            result = landmarkers.detect(video, nextTimestamp(now));
          } catch {
            return;
          }
          // Live check skips sharpness: motion while signing is normal; blur is judged on the full clip.
          const obs = toObservation(result.hands, result.pose, { t: now / 1000, brightness, sharpness: null });
          const verdict = evaluateFrame(obs, criteria);
          entries.push({ time: now, verdict });
          while (entries.length && now - entries[0].time > criteria.live.windowSeconds * 2000) entries.shift();
          const next = evaluateWindow(entries, now, criteria);
          if (!sameStatus(next, current)) {
            current = next;
            setStatus(next);
          }

          const canvas = canvasRef.current;
          if (!canvas) return;
          const ctx = prepareCanvas(canvas);
          const { overlay: show, trail: showTrail, mirror: m, reduced: r } = opts.current;
          const layout = layoutFor(video, canvas, m);
          if (!show) {
            ctx.clearRect(0, 0, layout.boxWidth, layout.boxHeight);
            return;
          }
          const keys = [];
          const hands = obs.hands.map((hand, i) => {
            const key = hand.side || `hand-${i}`;
            keys.push(key);
            const points = smoother.smooth(key, hand.points);
            if (showTrail && !r) trails.push(hand.side || "unknown", points[8]);
            return { ...hand, points };
          });
          smoother.retain(keys);
          trails.retain(hands.map((h) => h.side || "unknown"));
          drawScene(
            ctx,
            { hands, pose: obs.poses[0] || null, cutOffSides: next.cutOffSides, level: next.level, trails: trails },
            layout,
            { glow: !r, trail: showTrail && !r, showPose: true }
          );
        };
        cancel = scheduleFrame(videoRef.current, tick);
      })
      .catch(() => {
        if (!stopped) setAvailable(false);
      });

    return () => {
      stopped = true;
      cancel();
      const canvas = canvasRef.current;
      if (canvas) canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [active, videoRef, canvasRef]);

  return { status, available, delegate };
}

/** Replays stored landmarks over a recorded clip during review. */
export function useReviewOverlay({ videoRef, canvasRef, observations, enabled, mirror = false, reduced = false }) {
  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return undefined;
    let cancel = () => {};
    let stopped = false;

    const render = () => {
      const ctx = prepareCanvas(canvas);
      const layout = layoutFor(video, canvas, mirror);
      if (!enabled || !observations?.length || !video.videoWidth) {
        ctx.clearRect(0, 0, layout.boxWidth, layout.boxHeight);
        return;
      }
      const obs = observationAt(observations, video.currentTime);
      drawScene(ctx, obs ? { hands: obs.hands, pose: obs.poses[0] || null, cutOffSides: [], level: "good" } : null, layout, {
        glow: !reduced,
        trail: false,
        showPose: true,
      });
    };
    const loop = () => {
      if (stopped) return;
      render();
      if (!video.paused && !video.ended) cancel = scheduleFrame(video, loop);
    };
    const onPlay = () => {
      cancel();
      loop();
    };
    const events = ["play", "seeked", "loadeddata", "pause"];
    events.forEach((e) => video.addEventListener(e, e === "play" ? onPlay : render));
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(render) : null;
    ro?.observe(canvas);
    render();
    return () => {
      stopped = true;
      cancel();
      ro?.disconnect();
      events.forEach((e) => video.removeEventListener(e, e === "play" ? onPlay : render));
    };
  }, [videoRef, canvasRef, observations, enabled, mirror, reduced]);
}

/** Persisted boolean preference (localStorage, safe if unavailable). */
export function useStoredToggle(key, initial) {
  const [value, setValue] = useState(() => {
    try {
      const raw = window.localStorage.getItem(key);
      return raw === null ? initial : raw === "1";
    } catch {
      return initial;
    }
  });
  const update = (next) => {
    setValue(next);
    try {
      window.localStorage.setItem(key, next ? "1" : "0");
    } catch {
      /* storage unavailable */
    }
  };
  return [value, update];
}
