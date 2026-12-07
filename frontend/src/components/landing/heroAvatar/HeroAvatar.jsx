import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { BUILTIN_ASSETS, detectHeroAssets } from "./assets";
import { createBlinkSchedule } from "./blink";
import { createChromaKeyRenderer } from "./chromaKey";
import HeroCharacter from "./HeroCharacter";
import { idleLoopsActive, initialWaveState, waveReducer } from "./waveMachine";
import "./heroAvatar.css";

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(
    () => typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
  );
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return undefined;
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return reduced;
}

/** Wait until the page has painted and the browser is idle (never slow the hero down). */
function afterFirstPaint(cb) {
  let id;
  const run = () => {
    id = "requestIdleCallback" in window ? window.requestIdleCallback(cb, { timeout: 2500 }) : window.setTimeout(cb, 300);
  };
  if (document.readyState === "complete") run();
  else window.addEventListener("load", run, { once: true });
  return () => {
    window.removeEventListener("load", run);
    if ("cancelIdleCallback" in window && typeof id === "number") window.cancelIdleCallback(id);
    window.clearTimeout(id);
  };
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => (img.decode ? img.decode().then(() => resolve(img), () => resolve(img)) : resolve(img));
    img.onerror = reject;
    img.src = src;
  });
}

/**
 * Hero character for the landing glass box. Shows the built-in vector girl
 * immediately; if center.* (+ wave/blink) exist in /avatar/hero/, those
 * images replace her automatically.
 */
export default function HeroAvatar({ onActiveChange }) {
  const reduced = usePrefersReducedMotion();
  const rootRef = useRef(null);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const framesRef = useRef([]);
  const keyerRef = useRef(null);
  const [assets, setAssets] = useState(BUILTIN_ASSETS);
  const [ready, setReady] = useState(true);
  const [blinking, setBlinking] = useState(false);
  const [hover, setHover] = useState(false);
  const [state, dispatch] = useReducer(waveReducer, { reduced, hasWave: true }, initialWaveState);

  useEffect(() => {
    onActiveChange?.(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- detect assets after first paint; preload only center first ----
  useEffect(() => {
    let alive = true;
    const cancel = afterFirstPaint(async () => {
      const { assets: found } = await detectHeroAssets();
      if (!alive) return;
      if (!found) {
        if (import.meta.env.DEV) {
          console.info(
            "[HeroAvatar] No character images in /avatar/hero/ — using the built-in character. " +
              "Add center.webp (and wave.mp4 / wave.webm / wave/frame_0001.webp…, optional blink.webp) to switch automatically."
          );
        }
        return;
      }
      try {
        await loadImage(found.center);
      } catch {
        return;
      }
      if (!alive) return;
      setAssets(found);
      setReady(true);
      dispatch({ type: "assets", hasWave: Boolean(found.wave), restart: true });
      // Decode the rest only after the character is on screen.
      window.setTimeout(async () => {
        if (found.blink) loadImage(found.blink).catch(() => {});
        if (found.wave?.type === "frames") {
          const imgs = [];
          for (let i = 1; i <= found.wave.count; i += 1) {
            imgs.push(loadImage(found.wave.pattern.replace("%04d", String(i).padStart(4, "0"))).catch(() => null));
          }
          framesRef.current = (await Promise.all(imgs)).filter(Boolean);
        }
      }, 400);
    });
    return () => {
      alive = false;
      cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    dispatch({ type: "reduced", value: reduced });
  }, [reduced]);

  // ---- visibility: only animate on screen and with the tab shown ----
  useEffect(() => {
    if (!ready || !rootRef.current) return undefined;
    const io = new IntersectionObserver(([e]) => dispatch({ type: "visible", value: e.isIntersecting }), { threshold: 0.35 });
    io.observe(rootRef.current);
    const onVis = () => dispatch({ type: "tab", hidden: document.hidden });
    onVis();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [ready]);

  // ---- play the wave ----
  const ended = useCallback(() => dispatch({ type: "ended" }), []);

  useEffect(() => {
    const wave = assets?.wave;
    if (!wave || state.mode !== "waving") return undefined;
    let raf = 0;
    let stopped = false;
    const video = videoRef.current;

    if ((wave.type === "webm" || wave.type === "mp4-key") && video) {
      if (state.paused) {
        video.pause();
        return undefined;
      }
      if (wave.type === "mp4-key" && !keyerRef.current && canvasRef.current) {
        keyerRef.current = createChromaKeyRenderer(canvasRef.current, wave.key);
      }
      const draw = () => {
        if (stopped) return;
        keyerRef.current?.draw(video);
        if (typeof video.requestVideoFrameCallback === "function") video.requestVideoFrameCallback(draw);
        else raf = requestAnimationFrame(draw);
      };
      if (wave.type === "mp4-key") draw();
      if (video.ended || video.currentTime >= (video.duration || Infinity) - 0.05) video.currentTime = 0;
      video.play().catch(() => ended());
      return () => {
        stopped = true;
        cancelAnimationFrame(raf);
        video.pause();
      };
    }

    if (wave.type === "frames") {
      const frames = framesRef.current;
      const canvas = canvasRef.current;
      if (!frames.length || !canvas || state.paused) {
        if (!frames.length) ended();
        return undefined;
      }
      const ctx = canvas.getContext("2d");
      canvas.width = frames[0].naturalWidth;
      canvas.height = frames[0].naturalHeight;
      const start = performance.now();
      const step = (now) => {
        if (stopped) return;
        const i = Math.floor(((now - start) / 1000) * wave.fps);
        if (i >= frames.length) {
          ended();
          return;
        }
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(frames[i], 0, 0);
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
      return () => {
        stopped = true;
        cancelAnimationFrame(raf);
      };
    }
    return undefined;
  }, [assets, state.mode, state.paused, state.plays, ended]);

  // ---- blinking (only with blink.* and while idling on screen) ----
  useEffect(() => {
    if (!assets?.blink || !idleLoopsActive(state)) {
      setBlinking(false);
      return undefined;
    }
    const schedule = createBlinkSchedule(Math.random, performance.now());
    let raf = 0;
    let last = false;
    const tick = (now) => {
      const closed = schedule.closed(now);
      if (closed !== last) {
        last = closed;
        setBlinking(closed);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [assets, state]);

  // ---- glow drifts a little toward the pointer (the character never turns) ----
  useEffect(() => {
    if (!ready || reduced) return undefined;
    const el = rootRef.current;
    let raf = 0;
    const onMove = (e) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        const nx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (window.innerWidth / 2)));
        const ny = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (window.innerHeight / 2)));
        el.style.setProperty("--ha-glow-x", `${(nx * 6).toFixed(2)}%`);
        el.style.setProperty("--ha-glow-y", `${(ny * 5).toFixed(2)}%`);
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(raf);
    };
  }, [ready, reduced]);

  // ---- clean up GPU/video resources ----
  useEffect(
    () => () => {
      keyerRef.current?.dispose();
      keyerRef.current = null;
      const v = videoRef.current;
      if (v) {
        v.pause();
        v.removeAttribute("src");
        v.load();
      }
      framesRef.current = [];
    },
    []
  );

  if (!ready || !assets) return null;
  const builtin = Boolean(assets.builtin);

  const wave = assets.wave;
  const waving = state.mode === "waving";
  const loops = idleLoopsActive(state);

  return (
    <div
      ref={rootRef}
      className={`hero-avatar ${builtin ? "is-builtin" : ""} ${loops ? "is-alive" : ""} ${hover ? "is-hover" : ""} ${waving ? "is-waving" : ""}`.trim()}
    >
      <div className="hero-avatar-bg" aria-hidden="true" />
      <div className="hero-avatar-glow" aria-hidden="true" />
      <div className="hero-avatar-shadow" aria-hidden="true" />
      <button
        type="button"
        className="hero-avatar-figure"
        onClick={() => dispatch({ type: "replay" })}
        onPointerEnter={() => setHover(true)}
        onPointerLeave={() => setHover(false)}
      >
        <span className="hero-avatar-body" role="img" aria-label="Friendly avatar waving hello">
          {builtin ? (
            <HeroCharacter waving={waving} blinking={blinking} onWaveEnd={ended} />
          ) : (
            <>
              <img className="hero-avatar-img" src={assets.center} alt="" draggable="false" />
              {assets.blink && <img className={`hero-avatar-img hero-avatar-blink ${blinking ? "is-on" : ""}`} src={assets.blink} alt="" draggable="false" />}
              {wave && (wave.type === "webm" || wave.type === "mp4-key") && (
                <video
                  ref={videoRef}
                  className={`hero-avatar-img hero-avatar-wave ${waving && wave.type === "webm" ? "is-on" : ""}`}
                  src={wave.src}
                  muted
                  playsInline
                  preload="metadata"
                  onEnded={ended}
                  aria-hidden="true"
                />
              )}
              {wave && (wave.type === "mp4-key" || wave.type === "frames") && (
                <canvas ref={canvasRef} className={`hero-avatar-img hero-avatar-wave ${waving ? "is-on" : ""}`} aria-hidden="true" />
              )}
            </>
          )}
        </span>
        <span className="hero-avatar-sr">Wave again</span>
      </button>
    </div>
  );
}
