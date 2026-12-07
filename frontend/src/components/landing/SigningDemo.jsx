import { useEffect, useRef, useState } from "react";
import { Check, Hand, PersonStanding, ScanLine, Video } from "lucide-react";
import { motion, useScroll, useSpring } from "motion/react";
import Reveal from "../ds/Reveal";
import { usePrefersReducedMotion } from "../ds/MotionPrimitives";
import { observationAt } from "../../quality/clipCheck";
import { useReviewOverlay } from "../../quality/useHandTracking";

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
    key: "answer",
    icon: Hand,
    title: "Get the answer in sign",
    text: "ISHARA is being built to reply through a signing avatar, so the answer comes back in Pakistan Sign Language. The avatar is still in development and will appear here once it is ready.",
  },
];

const MEDIA = `${import.meta.env.BASE_URL || "/"}media/`;
const FOOTAGE = `${MEDIA}10373842-hd_1920_1080_30fps.mp4`;
/* Landmarks detected from FOOTAGE, frame by frame, by the app's own MediaPipe
   hand and pose landmarkers (src/quality/mediapipe.js), then replayed by video
   time with the same overlay the review screen uses. */
const LANDMARKS = `${MEDIA}10373842-landmarks.json`;

/** The sticky camera frame. `step` is 0, 1 or 2. */
function StoryDevice({ step, loaded, near, reduced, videoRef, canvasRef, handsInView }) {
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !loaded) return;
    if (reduced || !near) {
      video.pause();
      return;
    }
    video.play?.().catch(() => {});
  }, [loaded, near, reduced, videoRef]);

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
              src={loaded ? FOOTAGE : undefined}
              muted
              loop
              playsInline
              preload={loaded ? "auto" : "none"}
              onLoadedData={(event) => {
                if (reduced) event.currentTarget.currentTime = 3.5;
                else if (near) event.currentTarget.play?.().catch(() => {});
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
          <span className={`lx-story-chip is-track ${handsInView ? "is-ok" : ""}`.trim()}>
            {handsInView ? <Check size={13} strokeWidth={2.8} /> : <span className="lx-story-wait-dot" />}
            {handsInView ? "Hands in view" : "Looking for hands"}
          </span>
        </div>

        <div className="lx-story-avatar">
          <span className="lx-story-avatar-halo" />
          <PersonStanding className="lx-story-avatar-figure" strokeWidth={1.3} />
          <span className="lx-story-avatar-label">Signing avatar</span>
          <span className="lx-story-badge">In development</span>
        </div>
      </div>

      <figcaption className="lx-device-caption">
        Sample footage · landmarks detected frame by frame by ISHARA’s hand tracker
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
  const [loaded, setLoaded] = useState(false);
  const [observations, setObservations] = useState(null);
  const [handsInView, setHandsInView] = useState(false);

  /* Load the footage once the section approaches; pause it while far away. */
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setNear(true);
      setLoaded(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        setNear(entry.isIntersecting);
        if (entry.isIntersecting) setLoaded(true);
      },
      { rootMargin: "600px 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!loaded) return undefined;
    let cancelled = false;
    fetch(LANDMARKS)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.observations?.length) setObservations(data.observations);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [loaded]);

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

  /* Stage two: stored per-frame landmarks drawn at the video's current time. */
  const tracking = active === 1 && Boolean(observations);
  useReviewOverlay({ videoRef, canvasRef, observations, enabled: tracking, mirror: false, reduced });

  useEffect(() => {
    const video = videoRef.current;
    if (!tracking || !video) {
      setHandsInView(false);
      return undefined;
    }
    /* The overlay redraws on every frame from the next "play"; the footage is already playing. */
    if (!video.paused) video.dispatchEvent(new Event("play"));
    const check = () => setHandsInView(Boolean(observationAt(observations, video.currentTime)?.hands.length));
    check();
    const timer = window.setInterval(check, 200);
    return () => window.clearInterval(timer);
  }, [tracking, observations]);

  const { scrollYProgress } = useScroll({ target: stepsRef, offset: ["start 60%", "end 60%"] });
  const rail = useSpring(scrollYProgress, { stiffness: 160, damping: 30, mass: 0.3 });

  return (
    <section ref={sectionRef} id="how-it-works" className="lx-section lx-demo lx-story" aria-labelledby="how-it-works-title">
      <div className="lx-shell">
        <Reveal className="lx-section-head">
          <span className="lx-eyebrow">How it works</span>
          <h2 id="how-it-works-title" tabIndex={-1} className="lx-title">
            From sign to <em>answer.</em>
          </h2>
          <p className="lx-lead">
            You sign your query, ISHARA tracks your hands and checks the recording, and the answer is
            designed to come back to you in sign.
          </p>
        </Reveal>

        <div className="lx-story-grid">
          <div className="lx-story-visual">
            <StoryDevice
              step={active}
              loaded={loaded}
              near={near}
              reduced={reduced}
              videoRef={videoRef}
              canvasRef={canvasRef}
              handsInView={handsInView}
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
