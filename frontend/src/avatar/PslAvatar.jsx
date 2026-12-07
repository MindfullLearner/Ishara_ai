import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Captions, CaptionsOff, Gauge, RotateCcw } from "lucide-react";
import { AVATAR_POSTER_URL, AVATAR_SEQUENCE_URL } from "./config";
import { activeWordIndex, captionLineIndex } from "./motion/captions";
import { loadSequence } from "./motion/loadSequence";
import "./avatar.css";

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return undefined;
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return reduced;
}

const isMobile = () =>
  typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches || window.innerWidth < 640);

function Poster() {
  const [failed, setFailed] = useState(false);
  if (!failed) {
    return <img className="psl-avatar-poster" src={AVATAR_POSTER_URL} alt="" onError={() => setFailed(true)} />;
  }
  return (
    <svg className="psl-avatar-poster" viewBox="0 0 200 220" aria-hidden="true">
      <defs>
        <radialGradient id="pslPosterGlow" cx="50%" cy="45%" r="55%">
          <stop offset="0%" stopColor="rgba(196,243,231,0.55)" />
          <stop offset="100%" stopColor="rgba(196,243,231,0)" />
        </radialGradient>
      </defs>
      <circle cx="100" cy="100" r="96" fill="url(#pslPosterGlow)" />
      <path d="M48 220c4-48 26-70 52-70s48 22 52 70z" fill="#0d86a6" />
      <circle cx="100" cy="92" r="38" fill="#c88e68" />
      <path d="M58 96c-8-40 18-64 44-62 30 2 50 24 40 64-4-22-16-32-40-34-22 2-38 12-44 32z" fill="#2d1a12" />
      <circle cx="86" cy="96" r="5" fill="#2a160d" />
      <circle cx="114" cy="96" r="5" fill="#2a160d" />
      <path d="M88 112q12 10 24 0" stroke="#b4565d" strokeWidth="3" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Interactive 3D greeting avatar.
 * Props:
 *  - sequenceUrl / sequence: greeting config (default /avatar/greeting.sequence.json)
 *  - captions: show the captions block (default true)
 *  - compact: smaller controls, for panels such as the result screen
 *  - autoPlay: greet when first visible (default true)
 *  - label: accessible name of the avatar
 */
export default function PslAvatar({
  sequenceUrl = AVATAR_SEQUENCE_URL,
  sequence: sequenceProp = null,
  captions: captionsProp = true,
  compact = false,
  autoPlay = true,
  className = "",
  label = "Animated avatar greeting you",
}) {
  const reduced = usePrefersReducedMotion();
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const engineRef = useRef(null);
  const chipRefs = useRef([]);
  const visibleRef = useRef(false);
  const greetedRef = useRef(false);

  const [sequence, setSequence] = useState(sequenceProp);
  const [status, setStatus] = useState("loading"); // loading | ready | fallback
  const [seqState, setSeqState] = useState({ index: -1, phase: "idle", lineTime: 0 });
  const [slow, setSlow] = useState(false);
  const [showCaptions, setShowCaptions] = useState(captionsProp);
  const [hintVisible, setHintVisible] = useState(true);
  const [wordTick, setWordTick] = useState(0);

  // ---- load the sequence (captions + motion files / placeholders) ----
  useEffect(() => {
    if (sequenceProp) {
      setSequence(sequenceProp);
      return undefined;
    }
    let alive = true;
    loadSequence(sequenceUrl)
      .then((s) => alive && setSequence(s))
      .catch(() => alive && setStatus("fallback"));
    return () => {
      alive = false;
    };
  }, [sequenceUrl, sequenceProp]);

  // ---- create the 3D engine lazily ----
  useEffect(() => {
    if (!sequence || !canvasRef.current) return undefined;
    let alive = true;
    let engine = null;
    (async () => {
      try {
        const mod = await import("./engine");
        if (!alive) return;
        if (!mod.webglAvailable()) throw new Error("WebGL unavailable");
        engine = new mod.AvatarEngine(canvasRef.current, {
          reduced,
          mobile: isMobile(),
          onSequence: (s) => setSeqState({ index: s.index, phase: s.phase, lineTime: s.lineTime }),
          onProgress: (index, p) => {
            chipRefs.current.forEach((el, i) => {
              if (el) el.style.setProperty("--psl-progress", i < index ? 1 : i === index ? Math.min(1, p) : 0);
            });
            if (sequence.lines[index]?.words?.length) setWordTick((n) => (n + 1) % 1e6);
          },
        });
        await engine.init();
        if (!alive) {
          engine.dispose();
          return;
        }
        engine.setLines(sequence.lines, sequence.pauseSeconds);
        engineRef.current = engine;
        if (import.meta.env.DEV) {
          // Dev-only helpers: window.__pslAvatar for manual testing, and
          // window.__pslAvatarPoster() downloads poster.webp for public/avatar/.
          window.__pslAvatar = engine;
          window.__pslAvatarPoster = () => {
            const a = document.createElement("a");
            a.href = engine.snapshot();
            a.download = "poster.webp";
            a.click();
          };
        }
        setStatus("ready");
        if (visibleRef.current) startPlayback();
      } catch (error) {
        if (alive) {
          console.info(`[PslAvatar] Showing the poster instead of 3D: ${error?.message || error}`);
          setStatus("fallback");
        }
        engine?.dispose();
      }
    })();
    return () => {
      alive = false;
      engineRef.current = null;
      engine?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sequence, reduced]);

  const startPlayback = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (reduced) {
      engine.renderPose(0); // static friendly pose, no idle loop
      return;
    }
    engine.start();
    if (autoPlay && !greetedRef.current) {
      greetedRef.current = true;
      window.setTimeout(() => engineRef.current?.greet(), 500);
    }
  }, [autoPlay, reduced]);

  // ---- render only while visible and the tab is shown ----
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const io = new IntersectionObserver(
      ([entry]) => {
        visibleRef.current = entry.isIntersecting;
        if (entry.isIntersecting && !document.hidden) startPlayback();
        else engineRef.current?.stop();
      },
      { threshold: 0.2 }
    );
    io.observe(el);
    const onVis = () => {
      if (document.hidden) engineRef.current?.stop();
      else if (visibleRef.current) startPlayback();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [startPlayback, status]);

  // ---- resize ----
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(() => {
      engineRef.current?.resize();
      if (reduced || !engineRef.current?.running) engineRef.current?.renderPose(0);
    });
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [status, reduced]);

  // ---- she looks at the visitor: pointer on desktop, last tap on touch ----
  useEffect(() => {
    if (status !== "ready" || reduced) return undefined;
    const onMove = (e) => {
      const canvas = canvasRef.current;
      const engine = engineRef.current;
      if (!canvas || !engine) return;
      if (e.pointerType === "touch" && e.type === "pointermove" && e.buttons === 0) return;
      const r = canvas.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height * 0.32; // her eyes, roughly
      const nx = (e.clientX - cx) / Math.max(320, window.innerWidth * 0.45);
      const ny = (e.clientY - cy) / Math.max(320, window.innerHeight * 0.55);
      engine.setLookTarget(nx, ny);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onMove);
    };
  }, [status, reduced]);

  // Clear the per-line progress bars when the greeting finishes.
  useEffect(() => {
    if (seqState.phase === "idle") chipRefs.current.forEach((el) => el?.style.setProperty("--psl-progress", 0));
  }, [seqState.phase]);

  const lines = sequence?.lines || [];
  const activeIndex = captionLineIndex(seqState);
  const active = lines[activeIndex];
  const playing = seqState.phase === "line" || seqState.phase === "pause";

  const words = active?.words || [];
  const wordIndex = useMemo(
    () => (seqState.phase === "line" ? activeWordIndex(words, engineRef.current?.seq?.state.lineTime ?? 0) : -1),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [wordTick, seqState, words]
  );

  function dismissHint() {
    if (hintVisible) setHintVisible(false);
  }

  function replay() {
    dismissHint();
    const engine = engineRef.current;
    if (!engine) return;
    if (reduced) {
      // one gentle greeting without idle loops, then stop
      engine.start();
      engine.greet();
      window.setTimeout(() => engineRef.current?.stop(), 9000);
      return;
    }
    engine.greet();
  }

  function jump(i) {
    dismissHint();
    const engine = engineRef.current;
    if (!engine) {
      setSeqState({ index: i, phase: "line", lineTime: 0 });
      return;
    }
    engine.jumpTo(i);
    if (reduced) {
      engine.start();
      window.setTimeout(() => engineRef.current?.stop(), 6000);
    }
  }

  function toggleSlow() {
    const next = !slow;
    setSlow(next);
    engineRef.current?.setSpeed(next ? 0.5 : 1);
  }

  const chip = active?.showPreviewChip;
  const fallback = status === "fallback";

  return (
    <div ref={wrapRef} className={`psl-avatar ${compact ? "is-compact" : ""} ${className}`.trim()}>
      <div className="psl-avatar-stage">
        <div className="psl-avatar-glow" aria-hidden="true" />
        {fallback ? (
          <Poster />
        ) : (
          <canvas
            ref={canvasRef}
            className={`psl-avatar-canvas ${status === "ready" ? "is-ready" : ""}`}
            role="img"
            aria-label={`${label}. ${active ? `Now: ${active.captions.en}` : ""}`}
            onClick={replay}
            onPointerEnter={() => engineRef.current?.setHover(true)}
            onPointerLeave={() => engineRef.current?.setHover(false)}
          />
        )}
        {status === "loading" && <div className="psl-avatar-loading" aria-hidden="true" />}
        {chip && (
          <span className="psl-avatar-chip" title="Placeholder motion until a PSL signer's recording is imported and approved">
            Preview animation
          </span>
        )}
        {hintVisible && status === "ready" && (
          <span className="psl-avatar-hint" aria-hidden="true">
            Click to replay
          </span>
        )}
      </div>

      {lines.length > 0 && (
        <div className="psl-avatar-controls" role="group" aria-label="Greeting controls">
          <div className="psl-avatar-lines">
            {lines.map((line, i) => (
              <button
                key={line.id}
                ref={(el) => (chipRefs.current[i] = el)}
                type="button"
                className={`psl-line-chip ${activeIndex === i && playing ? "is-active" : ""}`}
                aria-pressed={activeIndex === i && playing}
                aria-label={`Play line ${i + 1}: ${line.captions.en}`}
                onClick={() => jump(i)}
              >
                <span className="psl-line-num" aria-hidden="true">
                  {i + 1}
                </span>
                {line.short}
                <span className="psl-line-progress" aria-hidden="true" />
              </button>
            ))}
          </div>
          <div className="psl-avatar-tools">
            <button type="button" className="psl-tool" onClick={replay} aria-label="Replay the whole greeting">
              <RotateCcw size={18} strokeWidth={2} aria-hidden="true" />
            </button>
            <button type="button" className="psl-tool" onClick={toggleSlow} aria-pressed={slow} aria-label="Slow motion, half speed">
              <Gauge size={18} strokeWidth={2} aria-hidden="true" />
              <span className="psl-tool-text">0.5x</span>
            </button>
            <button
              type="button"
              className="psl-tool"
              onClick={() => setShowCaptions((v) => !v)}
              aria-pressed={showCaptions}
              aria-label={showCaptions ? "Hide captions" : "Show captions"}
            >
              {showCaptions ? <Captions size={18} strokeWidth={2} aria-hidden="true" /> : <CaptionsOff size={18} strokeWidth={2} aria-hidden="true" />}
            </button>
          </div>
        </div>
      )}

      {(showCaptions || fallback || reduced) && active && (
        <div className="psl-captions" aria-live="polite">
          <p className="psl-cap-ur" lang="ur" dir="rtl">
            {active.captions.ur}
          </p>
          <p className="psl-cap-roman" lang="ur-Latn">
            {words.length
              ? words.map((w, i) => (
                  <span key={i} className={i === wordIndex ? "is-word" : undefined}>
                    {w.text}{" "}
                  </span>
                ))
              : active.captions.roman}
          </p>
          <p className="psl-cap-en" lang="en">
            {active.captions.en}
          </p>
          <span className="ds-sr-only">Captions show the meaning of the line, not a word-for-word transcription of the signs.</span>
        </div>
      )}
    </div>
  );
}
