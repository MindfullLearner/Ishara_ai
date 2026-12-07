import { useRef, useState } from "react";
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useSpring,
  useTransform,
} from "motion/react";
import {
  ISHARA_CINEMATIC_EASE,
  ISHARA_EASE,
  usePrefersReducedMotion,
} from "../ds/MotionPrimitives";
import HeroAvatar from "./heroAvatar/HeroAvatar";

const HAND_TRACE_PATH =
  "M24 252C76 154 148 112 204 142C252 168 186 238 148 206C106 170 176 74 282 72C324 71 348 86 364 102";

const HAND_TRACE_ECHO_PATH =
  "M32 258C82 164 152 122 206 150C250 174 190 240 154 212C116 178 182 86 284 82C324 81 346 94 360 110";

const LANDMARK_NODES = [
  {
    id: "inflection",
    cx: 132,
    cy: 168,
    labelX: 144,
    labelY: 163,
    tag: "P1 · 132, 168",
    r: 5.2,
    delay: 0.78,
  },
  {
    id: "crest",
    cx: 296,
    cy: 72,
    labelX: 308,
    labelY: 66,
    tag: "P2 · 296, 072",
    r: 5.2,
    delay: 1.15,
  },
  {
    id: "endpoint",
    cx: 372,
    cy: 110,
    labelX: 318,
    labelY: 132,
    tag: "END · 372, 110",
    r: 6.2,
    delay: 1.50,
  },
];

/**
 * Translucent mint/teal glassmorphism stage for the ISHARA AI hero.
 *
 * Implements a multi-plane holographic depth system:
 * 1. Atmospheric backdrop with inverse parallax
 * 2. 3D tilted glassmorphism panel with specular highlight
 * 3. Gesture-inspired hand trajectory curve with luminous packet & spatial echo
 * 4. Calibrated computer-vision landmark nodes with arrival ripples & telemetry tags
 * 5. Floating depth-shifted editorial caption
 */
export default function HeroMotionStage({
  scrollProgress,
  pointerX: externalPointerX,
  pointerY: externalPointerY,
}) {
  const stageRef = useRef(null);
  const reduced = usePrefersReducedMotion();
  // True once the hero character's images exist and are loaded; until then
  // the original illustration below is shown unchanged.
  const [avatarOn, setAvatarOn] = useState(false);

  const fallbackX = useMotionValue(0);
  const fallbackY = useMotionValue(0);
  const pointerX = externalPointerX ?? fallbackX;
  const pointerY = externalPointerY ?? fallbackY;

  // Ultra-silky spring with luxury deceleration
  const smoothX = useSpring(pointerX, { stiffness: 95, damping: 24, mass: 0.68 });
  const smoothY = useSpring(pointerY, { stiffness: 95, damping: 24, mass: 0.68 });

  // Atmospheric background inverse parallax
  const atmosphereX = useTransform(smoothX, [-1, 1], [16, -16]);
  const atmosphereY = useTransform(smoothY, [-1, 1], [14, -14]);

  // Restrained 3D glass tilt driven by cursor position
  const rigRotateY = useTransform(smoothX, [-1, 1], [-5.8, 5.8]);
  const rigRotateX = useTransform(smoothY, [-1, 1], [4.8, -4.8]);

  // Layered internal parallax between glass surface and trajectory plane
  const traceShiftX = useTransform(smoothX, [-1, 1], [-12, 12]);
  const traceShiftY = useTransform(smoothY, [-1, 1], [-9, 9]);

  // Caption micro-parallax
  const captionShiftX = useTransform(smoothX, [-1, 1], [-4, 4]);
  const captionShiftY = useTransform(smoothY, [-1, 1], [-3, 3]);

  // Cursor-reactive specular highlight across the frosted glass
  const sheenPercentX = useTransform(smoothX, [-1, 1], [22, 78]);
  const sheenPercentY = useTransform(smoothY, [-1, 1], [18, 72]);
  const sheenBackground = useMotionTemplate`radial-gradient(320px circle at ${sheenPercentX}% ${sheenPercentY}%, rgba(255, 255, 255, 0.28), rgba(196, 243, 231, 0.08) 46%, transparent 74%)`;

  // Smooth vertical scroll parallax
  const stageScrollY = useTransform(scrollProgress, [0, 1], [0, -44]);
  const stageOpacity = useTransform(scrollProgress, [0, 0.92], [1, 0.25]);

  function handleLocalMove(e) {
    if (reduced || externalPointerX || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(rect.width, 1) - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / Math.max(rect.height, 1) - 0.5) * 2;
    fallbackX.set(Math.max(-1, Math.min(1, nx)));
    fallbackY.set(Math.max(-1, Math.min(1, ny)));
  }

  function handleLocalLeave() {
    if (externalPointerX) return;
    fallbackX.set(0);
    fallbackY.set(0);
  }

  return (
    <motion.div
      ref={stageRef}
      className="ds-hero-visual-stage"
      onPointerMove={handleLocalMove}
      onPointerLeave={handleLocalLeave}
      style={reduced ? undefined : { y: stageScrollY, opacity: stageOpacity }}
    >
      {/* Subtle mint/teal atmospheric halo behind the glass panel with inverse parallax */}
      <motion.div
        className="ds-hero-stage-atmosphere"
        style={reduced ? undefined : { x: atmosphereX, y: atmosphereY }}
        aria-hidden="true"
      />

      {/* 3D tilt + entrance rig */}
      <motion.div
        className="ds-hero-glass-rig"
        initial={reduced ? false : { opacity: 0, y: 34, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{
          duration: reduced ? 0.01 : 0.88,
          delay: 0.18,
          ease: ISHARA_CINEMATIC_EASE,
        }}
        style={
          reduced || avatarOn
            ? undefined // the character always faces forward: no glass tilt
            : {
                rotateX: rigRotateX,
                rotateY: rigRotateY,
              }
        }
      >
        {/* Gentle ambient floating movement */}
        <motion.div
          className="ds-hero-glass-float"
          animate={reduced ? undefined : { y: [0, -7, 0] }}
          transition={
            reduced
              ? undefined
              : {
                  duration: 6.2,
                  repeat: Infinity,
                  repeatType: "mirror",
                  ease: "easeInOut",
                }
          }
        >
          {/* Translucent mint/teal glassmorphism panel */}
          <div className={`ds-hero-glass-panel ${avatarOn ? "has-hero-avatar" : ""}`.trim()}>
            <div className="ds-hero-glass-inner-glow" aria-hidden="true" />
            {!reduced && (
              <motion.div
                className="ds-hero-glass-sheen"
                style={{ background: sheenBackground }}
                aria-hidden="true"
              />
            )}

            {/* Elevated hand-motion trajectory curve & sequential landmark nodes */}
            <div className="ds-hero-trace-depth">
              <motion.div
                className="ds-hero-trace-stage"
                style={reduced ? undefined : { x: traceShiftX, y: traceShiftY }}
                aria-hidden="true"
              >
                <svg
                  className="ds-hero-trace-svg"
                  viewBox="0 0 400 300"
                  fill="none"
                  preserveAspectRatio="xMidYMid meet"
                  focusable="false"
                >
                  <defs>
                    <linearGradient
                      id="ishHeroTraceStroke"
                      x1="6%"
                      y1="84%"
                      x2="94%"
                      y2="24%"
                    >
                      <stop offset="0%" stopColor="rgba(232, 250, 244, 0.72)" />
                      <stop offset="48%" stopColor="rgba(255, 255, 255, 0.96)" />
                      <stop offset="100%" stopColor="#c4f3e7" />
                    </linearGradient>

                    <linearGradient
                      id="ishHeroTracePulse"
                      x1="0%"
                      y1="0%"
                      x2="100%"
                      y2="0%"
                    >
                      <stop offset="0%" stopColor="rgba(255, 255, 255, 0)" />
                      <stop offset="50%" stopColor="rgba(255, 232, 130, 0.96)" />
                      <stop offset="100%" stopColor="rgba(255, 255, 255, 0)" />
                    </linearGradient>

                    <radialGradient id="ishLandmarkHalo" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="rgba(255, 246, 207, 0.88)" />
                      <stop offset="42%" stopColor="rgba(196, 243, 231, 0.45)" />
                      <stop offset="100%" stopColor="rgba(47, 199, 163, 0)" />
                    </radialGradient>

                    <filter
                      id="ishTraceSoftGlow"
                      x="-20%"
                      y="-20%"
                      width="140%"
                      height="140%"
                    >
                      <feGaussianBlur stdDeviation="4.5" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>

                  {/* Secondary spatial depth echo trace */}
                  <motion.path
                    d={HAND_TRACE_ECHO_PATH}
                    stroke="rgba(196, 243, 231, 0.22)"
                    strokeWidth="1.2"
                    strokeDasharray="4 6"
                    strokeLinecap="round"
                    initial={reduced ? false : { pathLength: 0, opacity: 0 }}
                    animate={{ pathLength: 1, opacity: 0.6 }}
                    transition={{
                      pathLength: {
                        duration: reduced ? 0.01 : 1.45,
                        delay: 0.38,
                        ease: ISHARA_CINEMATIC_EASE,
                      },
                      opacity: {
                        duration: reduced ? 0.01 : 0.4,
                        delay: 0.38,
                      },
                    }}
                  />

                  {/* Soft luminous under-glow drawn synchronously with the main curve */}
                  <motion.path
                    d={HAND_TRACE_PATH}
                    stroke="rgba(196, 243, 231, 0.35)"
                    strokeWidth="6.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    filter="url(#ishTraceSoftGlow)"
                    initial={reduced ? false : { pathLength: 0, opacity: 0 }}
                    animate={{ pathLength: 1, opacity: 1 }}
                    transition={{
                      pathLength: {
                        duration: reduced ? 0.01 : 1.45,
                        delay: 0.32,
                        ease: ISHARA_CINEMATIC_EASE,
                      },
                      opacity: {
                        duration: reduced ? 0.01 : 0.4,
                        delay: 0.32,
                      },
                    }}
                  />

                  {/* Crisp curved hand-motion trajectory */}
                  <motion.path
                    d={HAND_TRACE_PATH}
                    stroke="url(#ishHeroTraceStroke)"
                    strokeWidth="2.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    initial={reduced ? false : { pathLength: 0, opacity: 0.4 }}
                    animate={{ pathLength: 1, opacity: 1 }}
                    transition={{
                      pathLength: {
                        duration: reduced ? 0.01 : 1.45,
                        delay: 0.32,
                        ease: ISHARA_CINEMATIC_EASE,
                      },
                      opacity: {
                        duration: reduced ? 0.01 : 0.45,
                        delay: 0.32,
                      },
                    }}
                  />

                  {/* Subtle spatial tracking chords between landmark coordinates */}
                  <motion.g
                    initial={reduced ? false : { opacity: 0 }}
                    animate={{ opacity: 0.28 }}
                    transition={{ duration: 1.1, delay: 0.85 }}
                  >
                    <line
                      x1="132"
                      y1="168"
                      x2="296"
                      y2="72"
                      stroke="#c4f3e7"
                      strokeWidth="1"
                      strokeDasharray="3 4"
                    />
                    <line
                      x1="296"
                      y1="72"
                      x2="372"
                      y2="110"
                      stroke="#c4f3e7"
                      strokeWidth="1"
                      strokeDasharray="3 4"
                    />
                  </motion.g>

                  {/* Fluid traveling highlight packet along the trajectory */}
                  {!reduced && (
                    <motion.path
                      d={HAND_TRACE_PATH}
                      stroke="url(#ishHeroTracePulse)"
                      strokeWidth="3.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeDasharray="56 500"
                      initial={{ strokeDashoffset: 556, opacity: 0 }}
                      animate={{
                        strokeDashoffset: [556, -56],
                        opacity: [0, 1, 1, 0],
                      }}
                      transition={{
                        duration: 4.0,
                        delay: 1.85,
                        repeat: Infinity,
                        repeatDelay: 0.9,
                        ease: [0.4, 0, 0.2, 1],
                      }}
                    />
                  )}

                  {/* Sequential glowing landmark points along the curve */}
                  {LANDMARK_NODES.map((node) => (
                    <g key={node.id}>
                      {/* Soft ambient glow halo behind each landmark */}
                      <motion.circle
                        cx={node.cx}
                        cy={node.cy}
                        r={node.r * 3.1}
                        fill="url(#ishLandmarkHalo)"
                        style={{ transformOrigin: "center", transformBox: "fill-box" }}
                        initial={reduced ? false : { scale: 0.35, opacity: 0 }}
                        animate={
                          reduced
                            ? { scale: 1, opacity: 0.62 }
                            : { scale: [0.94, 1.18], opacity: [0.52, 0.84] }
                        }
                        transition={
                          reduced
                            ? { duration: 0.01 }
                            : {
                                duration: 2.6,
                                delay: node.delay,
                                repeat: Infinity,
                                repeatType: "mirror",
                                ease: "easeInOut",
                              }
                        }
                      />

                      {/* Subtle one-shot arrival ring expansion when curve reaches node */}
                      {!reduced && (
                        <motion.circle
                          cx={node.cx}
                          cy={node.cy}
                          r={node.r}
                          stroke="#fff6cf"
                          strokeWidth="1.5"
                          style={{ transformOrigin: "center", transformBox: "fill-box" }}
                          initial={{ scale: 0.75, opacity: 0 }}
                          animate={{ scale: [0.75, 2.5], opacity: [0.85, 0] }}
                          transition={{
                            duration: 0.85,
                            delay: node.delay,
                            ease: ISHARA_EASE,
                          }}
                        />
                      )}

                      {/* Crisp landmark ring */}
                      <motion.circle
                        cx={node.cx}
                        cy={node.cy}
                        r={node.r}
                        fill="rgba(16, 143, 120, 0.42)"
                        stroke="#f6fffc"
                        strokeWidth="2.1"
                        style={{ transformOrigin: "center", transformBox: "fill-box" }}
                        initial={reduced ? false : { scale: 0.4, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{
                          duration: reduced ? 0.01 : 0.42,
                          delay: reduced ? 0 : node.delay,
                          ease: ISHARA_EASE,
                        }}
                      />

                      {/* Warm inner luminous pinpoint */}
                      <motion.circle
                        cx={node.cx}
                        cy={node.cy}
                        r={2.0}
                        fill="#fff6cf"
                        style={{ transformOrigin: "center", transformBox: "fill-box" }}
                        initial={reduced ? false : { scale: 0, opacity: 0 }}
                        animate={
                          reduced
                            ? { scale: 1, opacity: 0.95 }
                            : { scale: [0, 1.3, 1], opacity: [0, 1, 0.94] }
                        }
                        transition={{
                          duration: reduced ? 0.01 : 0.5,
                          delay: reduced ? 0 : node.delay + 0.06,
                          ease: ISHARA_EASE,
                        }}
                      />

                      {/* Quiet telemetry coordinate tag */}
                      <motion.text
                        x={node.labelX}
                        y={node.labelY}
                        fill="rgba(196, 243, 231, 0.72)"
                        className="ds-hero-landmark-tag"
                        initial={reduced ? false : { opacity: 0, y: 3 }}
                        animate={{ opacity: 0.75, y: 0 }}
                        transition={{
                          duration: reduced ? 0.01 : 0.45,
                          delay: node.delay + 0.12,
                          ease: ISHARA_EASE,
                        }}
                      >
                        {node.tag}
                      </motion.text>
                    </g>
                  ))}
                </svg>
              </motion.div>
            </div>

            {/* Explanatory caption anchored below the trajectory with subtle parallax depth */}
            <motion.div
              className="ds-hero-glass-caption-depth"
              style={reduced ? undefined : { x: captionShiftX, y: captionShiftY }}
            >
              <motion.p
                className="ds-hero-glass-caption"
                initial={reduced ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: reduced ? 0.01 : 0.68,
                  delay: 0.58,
                  ease: ISHARA_CINEMATIC_EASE,
                }}
              >
                Natural{" "}
                <span className="ds-hero-glass-caption-accent">
                  hand motion and clear
                </span>
                <br />
                visual space for every sign.
              </motion.p>
            </motion.div>
            <HeroAvatar onActiveChange={setAvatarOn} />
          </div>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}
