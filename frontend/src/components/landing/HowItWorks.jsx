import { useRef, useState } from "react";
import { motion, useMotionValueEvent, useScroll, useSpring, useTransform } from "motion/react";
import { ArrowRight, Hand, MessagesSquare, PersonStanding, ScanFace } from "lucide-react";
import Reveal from "../ds/Reveal";
import { ISHARA_CINEMATIC_EASE, usePrefersReducedMotion } from "../ds/MotionPrimitives";

/* ---------- Mini step illustrations (pure SVG/CSS, no assets) ---------- */

function SignVisual() {
  return (
    <div className="ish-step-visual ish-step-visual--sign" aria-hidden="true">
      <span className="ish-frame-corner ish-frame-corner--tl" />
      <span className="ish-frame-corner ish-frame-corner--tr" />
      <span className="ish-frame-corner ish-frame-corner--bl" />
      <span className="ish-frame-corner ish-frame-corner--br" />
      <svg viewBox="0 0 120 80" className="ish-signer">
        <circle cx="60" cy="26" r="11" />
        <path d="M34 80c0-17 11.5-28 26-28s26 11 26 28" />
        <circle className="ish-signer-hand ish-signer-hand--l" cx="38" cy="50" r="5.5" />
        <circle className="ish-signer-hand ish-signer-hand--r" cx="84" cy="44" r="5.5" />
      </svg>
      <span className="ish-rec-chip">
        <span className="ish-rec-dot" />
        REC
      </span>
    </div>
  );
}

const LANDMARKS = [
  [60, 66], [48, 58], [40, 48], [34, 39], [29, 31],
  [52, 42], [50, 30], [49, 21], [48, 13],
  [60, 41], [60, 28], [60, 18], [60, 10],
  [68, 43], [70, 31], [71, 22], [72, 15],
  [75, 47], [80, 38], [83, 31], [86, 25],
];
const BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

function RecogniseVisual({ reduced }) {
  return (
    <div className="ish-step-visual ish-step-visual--recognise" aria-hidden="true">
      <svg viewBox="0 0 120 80" className="ish-hand-skeleton">
        {BONES.map(([a, b]) => (
          <line
            key={`${a}-${b}`}
            x1={LANDMARKS[a][0]}
            y1={LANDMARKS[a][1]}
            x2={LANDMARKS[b][0]}
            y2={LANDMARKS[b][1]}
          />
        ))}
        {LANDMARKS.map(([x, y], i) => (
          <motion.circle
            key={i}
            cx={x}
            cy={y}
            r={i === 0 ? 2.8 : 2.1}
            initial={reduced ? false : { opacity: 0, scale: 0 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true, amount: 0.6 }}
            transition={{ duration: 0.3, delay: reduced ? 0 : 0.15 + i * 0.03 }}
          />
        ))}
      </svg>
      <span className="ish-detect-chip">21 landmarks</span>
    </div>
  );
}

function AnswerVisual() {
  return (
    <div className="ish-step-visual ish-step-visual--answer" aria-hidden="true">
      <span className="ish-intent-chip">Intent · greeting</span>
      <div className="ish-reply-bubble">
        <span className="ish-reply-line" />
        <span className="ish-reply-line ish-reply-line--short" />
        <span className="ish-typing">
          <span />
          <span />
          <span />
        </span>
      </div>
    </div>
  );
}

function AvatarVisual() {
  return (
    <div className="ish-step-visual ish-step-visual--avatar" aria-hidden="true">
      <svg viewBox="0 0 120 80" className="ish-avatar-silhouette">
        <circle cx="60" cy="27" r="12" />
        <path d="M32 80c0-18 12.5-30 28-30s28 12 28 30" />
        <path className="ish-avatar-arm" d="M40 62c-8-6-10-16-6-24" />
        <path className="ish-avatar-arm ish-avatar-arm--r" d="M80 62c8-6 10-16 6-24" />
      </svg>
      <span className="ish-soon-chip">Coming soon</span>
    </div>
  );
}

/* ---------- Data ---------- */

const STEPS = [
  {
    key: "sign",
    icon: Hand,
    title: "Sign in PSL",
    text: "Record yourself with the live camera or upload a short clip. On-screen framing guides help keep your hands and upper body in view.",
    tags: ["Live camera", "Video upload"],
    Visual: SignVisual,
  },
  {
    key: "recognise",
    icon: ScanFace,
    title: "Recognition",
    text: "Hand and body landmarks are extracted from each frame, and a pretrained PSL model identifies the sign and the intent behind it.",
    tags: ["Landmarks", "PSL model", "Intent"],
    Visual: RecogniseVisual,
  },
  {
    key: "answer",
    icon: MessagesSquare,
    title: "Answer",
    text: "The intent is matched against the ISHARA knowledge base, and an AI language model writes a clear, relevant reply.",
    tags: ["Knowledge base", "AI response"],
    Visual: AnswerVisual,
  },
  {
    key: "avatar",
    icon: PersonStanding,
    title: "PSL Avatar",
    text: "A signing avatar will perform the reply in Pakistan Sign Language, so the whole conversation can stay in PSL.",
    tags: ["In development"],
    upcoming: true,
    Visual: AvatarVisual,
  },
];

const PIPELINE = [
  "Camera",
  "Landmark extraction",
  "PSL model",
  "Intent",
  "Knowledge base",
  "AI response",
  "PSL avatar",
];

/* ---------- Section ---------- */

export default function HowItWorks() {
  const reduced = usePrefersReducedMotion();
  const trackRef = useRef(null);
  const [activeIndex, setActiveIndex] = useState(reduced ? STEPS.length - 1 : -1);

  const { scrollYProgress } = useScroll({
    target: trackRef,
    offset: ["start 85%", "end 55%"],
  });
  const smooth = useSpring(scrollYProgress, { stiffness: 140, damping: 28, mass: 0.4 });
  const fill = useTransform(smooth, [0, 1], [0, 1]);

  useMotionValueEvent(scrollYProgress, "change", (value) => {
    const next = Math.min(STEPS.length - 1, Math.floor(value * STEPS.length + 0.15));
    setActiveIndex((prev) => (prev === next ? prev : next));
  });

  return (
    <section id="how-it-works" className="ish-section ish-how" aria-labelledby="how-it-works-title">
      <div className="ish-shell">
        <Reveal className="ish-section-head">
          <span className="ish-eyebrow">How it works</span>
          <h2 id="how-it-works-title" tabIndex={-1} className="ish-section-title">
            From a sign to an answer, in four steps
          </h2>
          <p className="ish-section-lead">
            ISHARA AI turns Pakistan Sign Language into understanding. Here is
            what happens between the moment you sign and the moment you get a
            reply.
          </p>
        </Reveal>

        <div className="ish-steps" ref={trackRef}>
          <div className="ish-steps-rail" aria-hidden="true">
            <motion.span
              className="ish-steps-rail-fill"
              style={reduced ? undefined : { "--ish-progress": fill }}
            />
          </div>

          <ol className="ish-steps-list">
            {STEPS.map((step, index) => {
              const Icon = step.icon;
              const isActive = index <= activeIndex;
              const { Visual } = step;
              return (
                <motion.li
                  key={step.key}
                  className={`ish-step ${isActive ? "is-active" : ""} ${step.upcoming ? "is-upcoming" : ""}`.trim()}
                  initial={reduced ? false : { opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.3 }}
                  transition={{ duration: 0.6, delay: reduced ? 0 : index * 0.08, ease: ISHARA_CINEMATIC_EASE }}
                >
                  <div className="ish-step-marker" aria-hidden="true">
                    <Icon size={20} strokeWidth={1.9} />
                  </div>
                  <article className="ish-step-card">
                    <Visual reduced={reduced} />
                    <div className="ish-step-body">
                      <span className="ish-step-number">Step {index + 1}</span>
                      <h3 className="ish-step-title">{step.title}</h3>
                      <p className="ish-step-text">{step.text}</p>
                      <ul className="ish-tag-list" aria-label={`${step.title} details`}>
                        {step.tags.map((tag) => (
                          <li key={tag} className={`ish-tag ${step.upcoming ? "ish-tag--soon" : ""}`.trim()}>
                            {tag}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </article>
                </motion.li>
              );
            })}
          </ol>
        </div>

        <Reveal className="ish-pipeline" delay={0.05}>
          <span className="ish-pipeline-label">Under the hood</span>
          <ol className="ish-pipeline-list" aria-label="Technical pipeline">
            {PIPELINE.map((item, index) => (
              <li key={item} className={`ish-pipeline-item ${index === PIPELINE.length - 1 ? "is-upcoming" : ""}`.trim()}>
                <span>{item}</span>
                {index < PIPELINE.length - 1 && (
                  <ArrowRight size={14} strokeWidth={2} className="ish-pipeline-arrow ds-rtl-flip" aria-hidden="true" />
                )}
              </li>
            ))}
          </ol>
        </Reveal>
      </div>
    </section>
  );
}
