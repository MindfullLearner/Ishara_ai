import { useEffect, useRef, useState } from "react";
import { useReducedMotionConfig } from "motion/react";
import IsharaConversation from "./brand/IsharaConversation";
import IsharaWordmark from "./brand/IsharaWordmark";
import FluidCanvas from "./fx/FluidCanvas";
import { splashFluidPreset } from "./fx/fluidPresets";
import { runBoot } from "../boot/bootProgress";

const ORBIT_MS = 5600; // one pacing cycle: covers the full opening sequence
const MIN_VISIBLE_MS = ORBIT_MS; // at least one full cycle (~5.6 s)
const MAX_VISIBLE_MS = 7000; // never block the app longer than this
const FADE_MS = 700;

/**
 * First-load splash: the brand illustration plays its opening sequence
 * (figures appear, hands sign, wordmark follows), a loading line driven by
 * real start-up work, and an interactive fluid surface underneath.
 * Rendered once per page load (App root), then removed from the DOM.
 */
const SPLASH_FLUID = splashFluidPreset();

export default function SplashScreen({ onDone }) {
  // Honours both the OS setting and the in-app "reduce motion" preference.
  const prefersReduced = useReducedMotionConfig();
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState("loading"); // loading → leaving → done
  const startedAt = useRef(performance.now());
  const finished = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const timers = [];

    function leave() {
      if (cancelled || finished.current) return;
      finished.current = true;
      setProgress(1);
      // Let the line visibly reach the end before fading.
      timers.push(setTimeout(() => !cancelled && setPhase("leaving"), 220));
    }

    // The line follows the pacing cycle but can never run ahead of the real
    // start-up work, so it only reaches the end when loading is truly done.
    let realProgress = 0;
    const tick = setInterval(() => {
      if (cancelled) return;
      const lap = Math.min(1, (performance.now() - startedAt.current) / MIN_VISIBLE_MS);
      setProgress((current) => Math.max(current, Math.min(lap, realProgress)));
    }, 100);
    timers.push(tick);

    runBoot((value) => {
      realProgress = value;
    }).then(() => {
      realProgress = 1;
      const elapsed = performance.now() - startedAt.current;
      // Leave at the end of a completed cycle.
      const laps = Math.max(1, Math.ceil(elapsed / ORBIT_MS));
      timers.push(setTimeout(leave, Math.max(0, laps * ORBIT_MS - elapsed)));
    });

    timers.push(setTimeout(leave, MAX_VISIBLE_MS));

    return () => {
      cancelled = true;
      timers.forEach((id) => {
        clearTimeout(id);
        clearInterval(id);
      });
    };
  }, []);

  useEffect(() => {
    if (phase !== "leaving") return undefined;
    const timer = setTimeout(() => {
      setPhase("done");
      onDone?.();
    }, FADE_MS + 40);
    return () => clearTimeout(timer);
  }, [phase, onDone]);

  // Keep the page underneath from scrolling while the splash is up.
  useEffect(() => {
    if (phase === "done") return undefined;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = previous;
    };
  }, [phase]);

  if (phase === "done") return null;

  const percent = Math.round(progress * 100);

  return (
    <div
      className={`ish-splash ${phase === "leaving" ? "is-leaving" : ""} ${prefersReduced ? "is-reduced" : ""}`.trim()}
      style={{ "--ish-splash-fade": `${FADE_MS}ms` }}
    >
      {prefersReduced ? (
        <div className="ish-fluid ish-fluid--fallback" aria-hidden="true" />
      ) : (
        <FluidCanvas className="ish-splash-fluid" options={SPLASH_FLUID} />
      )}

      <div className="ish-splash-center" role="status" aria-live="polite" aria-busy={phase === "loading"}>
        <div className="ish-splash-mark" aria-hidden="true">
          <IsharaConversation
            className="ish-splash-convo"
            size={200}
            stroke={1.6}
            animate={!prefersReduced}
          />
        </div>

        <div aria-hidden="true">
          <IsharaWordmark className="ish-splash-wordmark" />
        </div>

        <div className="ish-splash-line" aria-hidden="true">
          <span style={{ inlineSize: `${Math.max(0, Math.min(1, progress)) * 100}%` }} />
        </div>

        <span className="ds-sr-only">
          {phase === "loading" ? `Loading ISHARA AI, ${percent}%` : "ISHARA AI is ready"}
        </span>
      </div>

      <p className="ish-splash-hint" aria-hidden="true">
        Move or drag to paint
      </p>
    </div>
  );
}
