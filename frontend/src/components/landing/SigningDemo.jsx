import { useEffect, useRef, useState } from "react";
import { Check, Hand, ScanLine, Languages, Video } from "lucide-react";
import { motion, useMotionValueEvent, useScroll, useSpring } from "motion/react";
import HandConstellation from "../brand/HandConstellation";
import Reveal from "../ds/Reveal";
import { usePrefersReducedMotion } from "../ds/MotionPrimitives";

export const DEMO_STEPS = [
  {
    key: "sign",
    icon: Video,
    title: "Sign",
    text: "Record with the live camera or upload a clip. Framing guides keep your hands and upper body in view.",
  },
  {
    key: "track",
    icon: Hand,
    title: "Track",
    text: "21 points on each hand and your upper body are tracked right in your browser. Nothing is uploaded yet.",
  },
  {
    key: "check",
    icon: ScanLine,
    title: "Check",
    text: "A quality check confirms the clip is clear and well framed before you choose to submit it.",
  },
  {
    key: "translate",
    icon: Languages,
    title: "Translate",
    text: "Your signing comes back as English and Urdu text, saved privately to your history.",
  },
];

function useMediaQuery(query) {
  const [matches, setMatches] = useState(() =>
    typeof window !== "undefined" && window.matchMedia ? window.matchMedia(query).matches : false
  );
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mql = window.matchMedia(query);
    const update = () => setMatches(mql.matches);
    update();
    mql.addEventListener("change", update);
    return () => mql.removeEventListener("change", update);
  }, [query]);
  return matches;
}

const CHIPS = ["Frame yourself", "Tracking · 21 points", "Framing looks good", "Translated"];

/** Illustrated mock of the live-camera screen at one of four stages (0–3). */
export function DemoDevice({ stage = 0, className = "" }) {
  return (
    <figure className={`lx-device is-stage-${stage} ${className}`.trim()}>
      <div className="lx-device-bar" aria-hidden="true">
        <span />
        <span />
        <span />
        <p>ishara.ai / live-camera</p>
      </div>
      <div className="lx-device-stage" aria-hidden="true">
        <svg className="lx-device-guide" viewBox="0 0 400 260" preserveAspectRatio="none">
          <path d="M18 56 V18 H56 M344 18 H382 V56 M382 204 V242 H344 M56 242 H18 V204" />
        </svg>
        <svg className="lx-device-signer" viewBox="0 0 400 260">
          <ellipse cx="200" cy="92" rx="34" ry="42" />
          <path d="M104 262 C110 190 150 156 200 156 C250 156 290 190 296 262 Z" />
        </svg>
        <div className="lx-device-hand">
          <HandConstellation pose="open" interactive={false} drawIn={false} tone="stage" />
        </div>
        <span className="lx-device-chip">
          {stage === 2 || stage === 3 ? <Check size={14} strokeWidth={2.6} /> : <span className="lx-device-chip-dot" />}
          {CHIPS[stage]}
        </span>
        <span className="lx-device-scan" />
        <div className="lx-device-result">
          <p className="lx-device-result-ur" lang="ur" dir="rtl">
            السلام علیکم، آپ کیسے ہیں؟
          </p>
          <p className="lx-device-result-en">Hello, how are you?</p>
        </div>
      </div>
      <figcaption className="lx-device-caption">Illustration of the live-camera flow · not a live demo</figcaption>
    </figure>
  );
}

function StepList({ active, onSelect }) {
  return (
    <ol className="lx-demo-steps">
      {DEMO_STEPS.map((step, index) => {
        const Icon = step.icon;
        const state = index === active ? "is-active" : index < active ? "is-done" : "";
        return (
          <li key={step.key} className={`lx-demo-step ${state}`.trim()} aria-current={index === active ? "step" : undefined}>
            <button type="button" className="lx-demo-step-btn" onClick={() => onSelect?.(index)} tabIndex={onSelect ? 0 : -1}>
              <span className="lx-demo-step-num">0{index + 1}</span>
              <span className="lx-demo-step-body">
                <span className="lx-demo-step-title">
                  <Icon size={18} strokeWidth={2} aria-hidden="true" />
                  {step.title}
                </span>
                <span className="lx-demo-step-text">{step.text}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export default function SigningDemo() {
  const reduced = usePrefersReducedMotion();
  const wide = useMediaQuery("(min-width: 960px)");
  const pinned = wide && !reduced;
  const sectionRef = useRef(null);
  const [stage, setStage] = useState(0);

  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ["start start", "end end"] });
  const rail = useSpring(scrollYProgress, { stiffness: 140, damping: 26, mass: 0.3 });

  useMotionValueEvent(scrollYProgress, "change", (value) => {
    if (!pinned) return;
    const next = Math.min(DEMO_STEPS.length - 1, Math.max(0, Math.floor(value * DEMO_STEPS.length * 0.999)));
    setStage((prev) => (prev === next ? prev : next));
  });

  function jumpTo(index) {
    const el = sectionRef.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const span = el.offsetHeight - window.innerHeight;
    window.scrollTo({ top: top + span * ((index + 0.5) / DEMO_STEPS.length), behavior: "smooth" });
  }

  const head = (
    <div className="lx-section-head">
      <span className="lx-eyebrow">How it works</span>
      <h2 id="how-it-works-title" tabIndex={-1} className="lx-title">
        Watch it <em>understand.</em>
      </h2>
      <p className="lx-lead">
        From the moment you sign to the moment you read your words, in four clear steps. Nothing
        depends on sound.
      </p>
    </div>
  );

  if (!pinned) {
    return (
      <section id="how-it-works" className="lx-section lx-demo lx-demo--stacked" aria-labelledby="how-it-works-title">
        <div className="lx-shell">
          <Reveal>{head}</Reveal>
          <ol className="lx-demo-stack">
            {DEMO_STEPS.map((step, index) => {
              const Icon = step.icon;
              return (
                <Reveal as="li" key={step.key} className="lx-demo-stack-item" delay={0.04}>
                  <div className="lx-demo-stack-copy">
                    <span className="lx-demo-step-num">0{index + 1}</span>
                    <h3 className="lx-demo-step-title">
                      <Icon size={18} strokeWidth={2} aria-hidden="true" />
                      {step.title}
                    </h3>
                    <p className="lx-demo-step-text">{step.text}</p>
                  </div>
                  <DemoDevice stage={index} />
                </Reveal>
              );
            })}
          </ol>
          <p className="lx-demo-next">
            <span className="lx-soon">Coming soon</span> A PSL avatar that signs replies back to you.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      id="how-it-works"
      ref={sectionRef}
      className="lx-section lx-demo lx-demo--pinned"
      aria-labelledby="how-it-works-title"
      style={{ "--lx-demo-steps": DEMO_STEPS.length }}
    >
      <div className="lx-demo-sticky">
        <div className="lx-shell lx-demo-grid">
          <div className="lx-demo-copy">
            {head}
            <div className="lx-demo-progress">
              <div className="lx-demo-rail" aria-hidden="true">
                <motion.span style={{ scaleY: rail }} />
              </div>
              <StepList active={stage} onSelect={jumpTo} />
            </div>
            <p className="lx-demo-next">
              <span className="lx-soon">Coming soon</span> A PSL avatar that signs replies back to you.
            </p>
          </div>
          <DemoDevice stage={stage} className="lx-demo-device" />
        </div>
      </div>
    </section>
  );
}
