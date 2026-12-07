import { useEffect, useRef, useState } from "react";
import { usePrefersReducedMotion } from "../ds/MotionPrimitives";

/**
 * "The Hand is the Brand" — the 21 hand landmarks that MediaPipe tracks
 * (0 = wrist, 1–4 thumb, 5–8 index, 9–12 middle, 13–16 ring, 17–20 pinky),
 * drawn as a constellation. Purely decorative: it is an illustration of
 * tracking, not live tracking, and is hidden from assistive technology.
 */

export const HAND_BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

const TIPS = new Set([4, 8, 12, 16, 20]);
const KNUCKLES = new Set([5, 9, 13, 17]);

/* Handshapes in a 400 × 400 box, wrist at the bottom centre. */
export const HAND_POSES = {
  open: {
    label: "Open hand",
    points: [
      [200, 360],
      [150, 330], [115, 295], [92, 262], [75, 232],
      [160, 235], [148, 180], [141, 143], [136, 110],
      [198, 228], [198, 165], [198, 124], [198, 88],
      [234, 236], [245, 180], [251, 143], [256, 112],
      [264, 256], [284, 214], [296, 186], [306, 160],
    ],
  },
  point: {
    label: "Index point",
    points: [
      [200, 360],
      [158, 330], [140, 300], [160, 278], [185, 272],
      [170, 240], [165, 185], [162, 148], [160, 112],
      [205, 240], [212, 205], [200, 228], [192, 250],
      [236, 248], [240, 215], [228, 236], [220, 256],
      [260, 264], [264, 236], [254, 252], [246, 268],
    ],
  },
  two: {
    label: "Two fingers",
    points: [
      [200, 360],
      [160, 330], [148, 300], [170, 282], [196, 280],
      [172, 238], [155, 185], [145, 150], [136, 118],
      [205, 236], [218, 182], [226, 146], [233, 114],
      [236, 250], [242, 218], [230, 238], [222, 258],
      [260, 266], [264, 240], [254, 256], [246, 270],
    ],
  },
  y: {
    label: "Y handshape",
    points: [
      [200, 360],
      [158, 328], [124, 300], [98, 276], [74, 258],
      [170, 250], [172, 214], [184, 236], [190, 258],
      [202, 246], [206, 210], [214, 234], [218, 256],
      [232, 250], [238, 216], [242, 240], [244, 260],
      [260, 262], [282, 222], [296, 196], [308, 170],
    ],
  },
};

const DEFAULT_SEQUENCE = ["open", "point", "two", "y"];

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export default function HandConstellation({
  className = "",
  sequence = DEFAULT_SEQUENCE,
  pose,
  hold = 1700,
  morph = 900,
  interactive = true,
  pointerTargetRef,
  tone = "stage",
  showLabel = false,
  drawIn = true,
}) {
  const reduced = usePrefersReducedMotion();
  const svgRef = useRef(null);
  const boneRefs = useRef([]);
  const jointRefs = useRef([]);
  const haloRefs = useRef([]);
  const pointer = useRef({ x: 0, y: 0, active: false });
  const current = useRef(HAND_POSES[pose || sequence[0]].points.map((p) => [...p]));
  const [labelKey, setLabelKey] = useState(pose || sequence[0]);

  const animated = !reduced && !pose && sequence.length > 1;

  useEffect(() => {
    const target = pointerTargetRef?.current || svgRef.current;
    if (!interactive || reduced || !target) return undefined;
    function move(event) {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      pointer.current = {
        x: ((event.clientX - rect.left) / Math.max(rect.width, 1)) * 400,
        y: ((event.clientY - rect.top) / Math.max(rect.height, 1)) * 400,
        active: true,
      };
    }
    function leave() {
      pointer.current.active = false;
    }
    target.addEventListener("pointermove", move, { passive: true });
    target.addEventListener("pointerleave", leave);
    return () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerleave", leave);
    };
  }, [interactive, reduced, pointerTargetRef]);

  useEffect(() => {
    const fixed = HAND_POSES[pose || sequence[0]].points;
    let raf = 0;
    let visible = true;
    let from = fixed.map((p) => [...p]);
    let to = fixed;
    let index = 0;
    let phaseStart = performance.now();
    let morphing = false;
    const offsets = fixed.map(() => [0, 0]);

    function paint() {
      const pts = current.current;
      for (let i = 0; i < pts.length; i += 1) {
        const x = pts[i][0] + offsets[i][0];
        const y = pts[i][1] + offsets[i][1];
        const joint = jointRefs.current[i];
        if (joint) {
          joint.setAttribute("cx", x.toFixed(1));
          joint.setAttribute("cy", y.toFixed(1));
        }
        const halo = haloRefs.current[i];
        if (halo) {
          halo.setAttribute("cx", x.toFixed(1));
          halo.setAttribute("cy", y.toFixed(1));
        }
      }
      HAND_BONES.forEach(([a, b], i) => {
        const line = boneRefs.current[i];
        if (!line) return;
        line.setAttribute("x1", (pts[a][0] + offsets[a][0]).toFixed(1));
        line.setAttribute("y1", (pts[a][1] + offsets[a][1]).toFixed(1));
        line.setAttribute("x2", (pts[b][0] + offsets[b][0]).toFixed(1));
        line.setAttribute("y2", (pts[b][1] + offsets[b][1]).toFixed(1));
      });
    }

    current.current = fixed.map((p) => [...p]);
    paint();
    if (reduced) return undefined;

    const observer =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
          })
        : null;
    if (observer && svgRef.current) observer.observe(svgRef.current);

    function tick(now) {
      raf = requestAnimationFrame(tick);
      if (!visible) return;

      if (animated) {
        const elapsed = now - phaseStart;
        if (!morphing && elapsed > hold) {
          morphing = true;
          phaseStart = now;
          from = current.current.map((p) => [...p]);
          index = (index + 1) % sequence.length;
          to = HAND_POSES[sequence[index]].points;
          setLabelKey(sequence[index]);
        } else if (morphing) {
          const t = Math.min(1, elapsed / morph);
          const e = easeInOut(t);
          current.current = from.map((p, i) => [p[0] + (to[i][0] - p[0]) * e, p[1] + (to[i][1] - p[1]) * e]);
          if (t >= 1) {
            morphing = false;
            phaseStart = now;
          }
        }
      }

      // Gentle idle sway + pointer attraction (joints lean toward the cursor).
      const sway = Math.sin(now / 1400) * 2.2;
      const { x: px, y: py, active } = pointer.current;
      current.current.forEach((p, i) => {
        let tx = i === 0 ? 0 : sway * (1 - p[1] / 400) * 1.6;
        let ty = 0;
        if (interactive && active) {
          const dx = px - p[0];
          const dy = py - p[1];
          const dist = Math.hypot(dx, dy);
          const pull = Math.max(0, 1 - dist / 220) * (TIPS.has(i) ? 0.16 : 0.08);
          tx += dx * pull;
          ty += dy * pull;
        }
        offsets[i][0] += (tx - offsets[i][0]) * 0.12;
        offsets[i][1] += (ty - offsets[i][1]) * 0.12;
      });
      paint();
    }
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      observer?.disconnect();
    };
  }, [animated, hold, morph, interactive, pose, reduced, sequence]);

  const initial = current.current;

  return (
    <div className={`ish-hand ish-hand--${tone} ${drawIn && !reduced ? "is-drawing" : ""} ${className}`.trim()} aria-hidden="true">
      <svg ref={svgRef} className="ish-hand-svg" viewBox="0 0 400 400" focusable="false">
        <g className="ish-hand-bones">
          {HAND_BONES.map(([a, b], i) => (
            <line
              key={`${a}-${b}`}
              ref={(el) => (boneRefs.current[i] = el)}
              x1={initial[a][0]}
              y1={initial[a][1]}
              x2={initial[b][0]}
              y2={initial[b][1]}
              pathLength="1"
              style={{ "--i": i }}
            />
          ))}
        </g>
        <g className="ish-hand-halos">
          {initial.map((p, i) =>
            TIPS.has(i) ? (
              <circle key={i} ref={(el) => (haloRefs.current[i] = el)} cx={p[0]} cy={p[1]} r="16" style={{ "--i": i }} />
            ) : null
          )}
        </g>
        <g className="ish-hand-joints">
          {initial.map((p, i) => (
            <circle
              key={i}
              ref={(el) => (jointRefs.current[i] = el)}
              cx={p[0]}
              cy={p[1]}
              r={i === 0 ? 9 : TIPS.has(i) ? 7.5 : 5.5}
              className={i === 0 ? "is-wrist" : TIPS.has(i) ? "is-tip" : KNUCKLES.has(i) ? "is-knuckle" : undefined}
              style={{ "--i": i }}
            />
          ))}
        </g>
      </svg>
      {showLabel && (
        <span className="ish-hand-label">
          <span className="ish-hand-label-dot" />
          21 landmarks · {HAND_POSES[labelKey]?.label}
        </span>
      )}
    </div>
  );
}
