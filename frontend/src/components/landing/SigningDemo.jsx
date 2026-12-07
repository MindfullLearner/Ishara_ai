import { useEffect, useRef, useState } from "react";
import { Check, FileText, ScanLine, Video } from "lucide-react";
import { motion, useScroll, useSpring } from "motion/react";
import Reveal from "../ds/Reveal";
import { usePrefersReducedMotion } from "../ds/MotionPrimitives";
import { loadLandmarkers } from "../../quality/mediapipe";
import { useHandTracking } from "../../quality/useHandTracking";

/* Each step drives one stage of the sticky camera frame on the right. */
export const DEMO_STEPS = [
  {
    key: "sign",
    icon: Video,
    title: "Sign your query",
    text: "Sign live with your camera, or upload a video you have already recorded. Guides on screen help you keep your hands and upper body in view.",
  },
  {
    key: "check",
    icon: ScanLine,
    title: "ISHARA checks the recording",
    text: "Your hands are tracked in the browser while the video is checked for framing, lighting and clarity. If something needs fixing, you are told what to change. Once it passes, it is saved to your history.",
  },
  {
    key: "result",
    icon: FileText,
    title: "Review the result",
    text: "The result appears beside your recording and stays in your history. Recognition is still being developed, so results are shown as clearly marked samples for now. Guidance signed by an avatar is the next stage of the project.",
  },
];

const FOOTAGE = `${import.meta.env.BASE_URL || "/"}media/10373842-hd_1920_1080_30fps.mp4`;

function trackingChip(available, status) {
  if (available === false) return { ok: false, text: "Hand tracking could not start in this browser" };
  if (available === null) return { ok: false, text: "Starting hand tracking…" };
  if (status.handsInFrame > 0) return { ok: true, text: "Hands in view" };
  return { ok: false, text: "Looking for hands" };
}

/** The sticky camera frame. `step` is 0, 1 or 2. */
function StoryDevice({ step, near, reduced, videoRef, canvasRef, chip }) {
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !near) return;
    if (reduced) {
      video.pause();
      return;
    }
    video.play?.().catch(() => {});
  }, [near, reduced, videoRef]);

  return (
    <figure className={`lx-device lx-story-device is-step-${step}`}>
      <div className="lx-device-bar" aria-hidden="true">
        <span />
        <span />
        <span />
        <p>ishara.ai / live camera</p>
      </div>

      <div className="lx-story-stage" aria-hidden="true">
        <div className="lx-story-feed">
          {/* Video and tracking canvas share one layer, so zooming keeps the landmarks aligned. */}
          <div className="lx-story-lens">
            <video
              ref={videoRef}
              className="lx-story-video"
              src={near ? FOOTAGE : undefined}
              muted
              loop
              playsInline
              autoPlay={!reduced}
              preload={near ? "auto" : "none"}
              onLoadedData={(event) => {
                if (reduced) event.currentTarget.currentTime = 3.5;
              }}
            />
            <canvas ref={canvasRef} className="lx-story-overlay" />
          </div>

          <svg className="lx-story-guide" viewBox="0 0 400 260" preserveAspectRatio="none">
            <path d="M18 56 V18 H56 M344 18 H382 V56 M382 204 V242 H344 M56 242 H18 V204" />
          </svg>

          <span className="lx-story-chip is-rec">
            <span className="lx-story-rec-dot" />
            Recording
          </span>
          <span className={`lx-story-chip is-track ${chip.ok ? "is-ok" : ""}`.trim()}>
            {chip.ok ? <Check size={13} strokeWidth={2.8} /> : <span className="lx-story-wait-dot" />}
            {chip.text}
          </span>
        </div>

        <div className="lx-story-result">
          <div className="lx-story-result-head">
            <span className="lx-story-result-title">Result</span>
            <span className="lx-story-badge">Sample output</span>
          </div>
          <div className="lx-story-row">
            <span className="lx-story-label">English</span>
            <span className="lx-story-line" style={{ "--w": "92%" }} />
            <span className="lx-story-line" style={{ "--w": "64%" }} />
          </div>
          <div className="lx-story-row is-ur">
            <span className="lx-story-label">Urdu · اردو</span>
            <span className="lx-story-line" style={{ "--w": "86%" }} />
            <span className="lx-story-line" style={{ "--w": "52%" }} />
          </div>
        </div>

        <div className="lx-story-meta">
          <span>Live camera</span>
          <span className="lx-story-saved">
            <Check size={12} strokeWidth={2.8} />
            Saved to your history
          </span>
        </div>
      </div>

      <figcaption className="lx-device-caption">
        Sample footage. The hand tracking in step two runs live in your browser.
      </figcaption>
    </figure>
  );
}

export default function SigningDemo() {
  const reduced = usePrefersReducedMotion();
  const sectionRef = useRef(null);
  const stepsRef = useRef(null);
  const itemRefs = useRef([]);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const [active, setActive] = useState(0);
  const [near, setNear] = useState(false);

  /* Load the footage and the tracking models only when the section approaches. */
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setNear(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        setNear(entry.isIntersecting);
        if (entry.isIntersecting) loadLandmarkers().catch(() => {});
      },
      { rootMargin: "600px 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!near) videoRef.current?.pause();
  }, [near]);

  /* The step crossing a line 60% down the viewport is the active one. */
  useEffect(() => {
    const items = itemRefs.current.filter(Boolean);
    if (!items.length || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(Number(entry.target.dataset.index));
        }
      },
      { rootMargin: "-60% 0px -39% 0px" }
    );
    items.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, []);

  /* The same tracking the live camera page uses, applied to the footage. */
  const { status, available } = useHandTracking({
    videoRef,
    canvasRef,
    active: near && active === 1,
    overlay: true,
    mirror: false,
    reduced,
  });

  const { scrollYProgress } = useScroll({ target: stepsRef, offset: ["start 60%", "end 60%"] });
  const rail = useSpring(scrollYProgress, { stiffness: 160, damping: 30, mass: 0.3 });

  return (
    <section ref={sectionRef} id="how-it-works" className="lx-section lx-demo lx-story" aria-labelledby="how-it-works-title">
      <div className="lx-shell">
        <Reveal className="lx-section-head">
          <span className="lx-eyebrow">How it works</span>
          <h2 id="how-it-works-title" tabIndex={-1} className="lx-title">
            From sign to <em>result.</em>
          </h2>
          <p className="lx-lead">
            You sign, ISHARA makes sure the recording is clear enough to use, and the result is kept
            in your history so you can return to it later.
          </p>
        </Reveal>

        <div className="lx-story-grid">
          <div className="lx-story-visual">
            <StoryDevice
              step={active}
              near={near}
              reduced={reduced}
              videoRef={videoRef}
              canvasRef={canvasRef}
              chip={trackingChip(available, status)}
            />
          </div>

          <div className="lx-story-steps-wrap">
            <div className="lx-story-rail" aria-hidden="true">
              <motion.span style={reduced ? { scaleY: (active + 1) / DEMO_STEPS.length } : { scaleY: rail }} />
            </div>
            <ol ref={stepsRef} className="lx-story-steps">
              {DEMO_STEPS.map((step, index) => {
                const Icon = step.icon;
                const state = index === active ? "is-active" : index < active ? "is-done" : "";
                return (
                  <li
                    key={step.key}
                    ref={(el) => {
                      itemRefs.current[index] = el;
                    }}
                    data-index={index}
                    className={`lx-story-step ${state}`.trim()}
                    aria-current={index === active ? "step" : undefined}
                  >
                    <span className="lx-story-dot" aria-hidden="true" />
                    <span className="lx-story-icon" aria-hidden="true">
                      <Icon size={20} strokeWidth={1.9} />
                    </span>
                    <h3 className="lx-story-title">{step.title}</h3>
                    <p className="lx-story-text">{step.text}</p>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
