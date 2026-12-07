import { useEffect, useRef, useState } from "react";
import { Check, FileText, ScanLine, Video } from "lucide-react";
import { motion, useScroll, useSpring } from "motion/react";
import { HAND_BONES, HAND_POSES } from "../brand/HandConstellation";
import Reveal from "../ds/Reveal";
import { usePrefersReducedMotion } from "../ds/MotionPrimitives";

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

/* ---------- The hand: one drawing shared by every stage ---------- */

const PTS = HAND_POSES.two.points;
/* Wrist at the bottom edge of the 400 × 260 frame, fingertips near the top. */
const HAND_TRANSFORM = "translate(200 262) scale(0.86) translate(-200 -360)";

const FINGERS = [
  /* drawn back to front: folded fingers, then raised fingers, thumb last */
  { chain: [17, 18, 19, 20], base: 21, tip: 17 },
  { chain: [13, 14, 15, 16], base: 24, tip: 19 },
  { chain: [5, 6, 7, 8], base: 26, tip: 20 },
  { chain: [9, 10, 11, 12], base: 27, tip: 21 },
  { chain: [1, 2, 3, 4], base: 30, tip: 23 },
];

const PALM = [0, 1, 5, 9, 13, 17].map((i) => PTS[i].join(",")).join(" ");

function segments({ chain, base, tip }) {
  const out = [];
  for (let s = 0; s < chain.length - 1; s += 1) {
    const t = s / (chain.length - 2 || 1);
    out.push({ a: PTS[chain[s]], b: PTS[chain[s + 1]], w: base + (tip - base) * t });
  }
  return out;
}

/* A short crease across a finger joint, perpendicular to the finger. */
function crease(i, prev, len = 7) {
  const [x, y] = PTS[i];
  const [px, py] = PTS[prev];
  const dx = x - px;
  const dy = y - py;
  const d = Math.hypot(dx, dy) || 1;
  const nx = (-dy / d) * len;
  const ny = (dx / d) * len;
  return `M${(x - nx).toFixed(1)} ${(y - ny).toFixed(1)} Q${(x + dx * 0.04).toFixed(1)} ${(y + dy * 0.04).toFixed(1)} ${(x + nx).toFixed(1)} ${(y + ny).toFixed(1)}`;
}

const CREASES = [
  [6, 5], [7, 6], [10, 9], [11, 10], [2, 1],
].map(([i, p]) => crease(i, p));

function Hand() {
  return (
    <g className="lx-story-hand">
      {/* the forearm leaves the frame at the bottom */}
      <path className="lx-story-skin-fill" d="M164 330 C162 360 160 380 158 420 L246 420 C242 380 238 360 236 330 Z" />

      <polygon className="lx-story-skin-edge" points={PALM} strokeWidth={36} />
      <polygon className="lx-story-skin" points={PALM} strokeWidth={32} />
      <ellipse className="lx-story-palm-light" cx="200" cy="300" rx="38" ry="44" />
      <path className="lx-story-crease" d="M168 286 C186 300 214 302 238 288" />
      <path className="lx-story-crease" d="M176 318 C194 326 214 324 230 312" />

      {FINGERS.map((finger) => {
        const segs = segments(finger);
        return (
          <g key={finger.chain[0]}>
            {segs.map((s, n) => (
              <line key={`e${n}`} className="lx-story-skin-edge" x1={s.a[0]} y1={s.a[1]} x2={s.b[0]} y2={s.b[1]} strokeWidth={s.w + 3.5} />
            ))}
            {segs.map((s, n) => (
              <line key={`f${n}`} className="lx-story-skin" x1={s.a[0]} y1={s.a[1]} x2={s.b[0]} y2={s.b[1]} strokeWidth={s.w} />
            ))}
          </g>
        );
      })}

      {CREASES.map((d) => (
        <path key={d} className="lx-story-crease" d={d} />
      ))}
    </g>
  );
}

function Landmarks() {
  return (
    <g className="lx-story-landmarks">
      {HAND_BONES.map(([a, b], i) => (
        <line
          key={`${a}-${b}`}
          className="lx-story-bone"
          x1={PTS[a][0]}
          y1={PTS[a][1]}
          x2={PTS[b][0]}
          y2={PTS[b][1]}
          pathLength={1}
          style={{ "--i": i }}
        />
      ))}
      {PTS.map(([x, y], i) => (
        <circle
          key={i}
          className={`lx-story-joint ${[4, 8, 12, 16, 20].includes(i) ? "is-tip" : ""}`.trim()}
          cx={x}
          cy={y}
          r={i === 0 ? 7 : 5.5}
          style={{ "--i": i }}
        />
      ))}
    </g>
  );
}

/** The sticky camera frame. `step` is 0, 1 or 2. */
export function StoryDevice({ step = 0 }) {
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
          <svg className="lx-story-scene" viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice">
            <defs>
              <linearGradient id="lx-skin" gradientUnits="userSpaceOnUse" x1="130" y1="110" x2="290" y2="380">
                <stop offset="0" stopColor="#d49a72" />
                <stop offset="0.55" stopColor="#c0845d" />
                <stop offset="1" stopColor="#a86c49" />
              </linearGradient>
              <radialGradient id="lx-palm-light" gradientUnits="userSpaceOnUse" cx="188" cy="282" r="60">
                <stop offset="0" stopColor="#f3c9a6" stopOpacity="0.55" />
                <stop offset="1" stopColor="#f3c9a6" stopOpacity="0" />
              </radialGradient>
              <filter id="lx-hand-shadow" x="-30%" y="-30%" width="160%" height="160%">
                <feDropShadow dx="6" dy="10" stdDeviation="9" floodColor="#1d3022" floodOpacity="0.35" />
              </filter>
            </defs>
            <g transform={HAND_TRANSFORM}>
              <g filter="url(#lx-hand-shadow)">
                <Hand />
              </g>
              <Landmarks />
            </g>
          </svg>

          <svg className="lx-story-guide" viewBox="0 0 400 260" preserveAspectRatio="none">
            <path d="M18 56 V18 H56 M344 18 H382 V56 M382 204 V242 H344 M56 242 H18 V204" />
          </svg>

          <span className="lx-story-chip is-rec">
            <span className="lx-story-rec-dot" />
            Recording
          </span>
          <span className="lx-story-chip is-ok">
            <Check size={13} strokeWidth={2.8} />
            Hands in view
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

      <figcaption className="lx-device-caption">Illustration of the ISHARA camera screen, not a product recording</figcaption>
    </figure>
  );
}

export default function SigningDemo() {
  const reduced = usePrefersReducedMotion();
  const stepsRef = useRef(null);
  const itemRefs = useRef([]);
  const [active, setActive] = useState(0);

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

  const { scrollYProgress } = useScroll({ target: stepsRef, offset: ["start 60%", "end 60%"] });
  const rail = useSpring(scrollYProgress, { stiffness: 160, damping: 30, mass: 0.3 });

  return (
    <section id="how-it-works" className="lx-section lx-demo lx-story" aria-labelledby="how-it-works-title">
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
            <StoryDevice step={active} />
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
