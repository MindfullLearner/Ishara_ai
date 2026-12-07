import { useEffect, useId, useRef } from "react";
import ART from "./isharaConversationArt";

/**
 * ISHARA AI brand illustration ("Fine line"): two people in conversation in
 * sign. She signs with a flat hand at her chin and an open palm; he answers
 * with a raised index finger and an upturned palm. Each arm is drawn whole,
 * from the shoulder through the elbow and forearm to the hand.
 *
 * tone="light"  → deep-green line, vermilion hands (ivory/light surfaces)
 * tone="dark"   → ivory line, light vermilion hands (green/dark surfaces)
 * variant="full" → the whole drawing in a square
 * variant="nav"  → heads, shoulders and hands only, cropped wide, for the navbar
 * stroke        → line weight in screen pixels (non-scaling); interior
 *                 details (hair, fingers, collar) are drawn a touch finer
 * animate       → play the opening movement once (full variant only)
 *
 * The opening movement turns each forearm about its elbow and each hand about
 * its wrist, so shoulders and upper arms stay still and a hand never leaves
 * its wrist. Every movement starts and ends at 0, so the sequence settles on
 * exactly the static drawing.
 */
const TONES = {
  light: { line: "#2f5d46", hand: "#e8553f" },
  dark: { line: "#fbf3e2", hand: "#ef6a55" },
};

const DETAIL = 0.7;
const EASE = "0.42 0 0.58 1";

function rotateValues(angles, [x, y]) {
  return angles.map((a) => `${a} ${x} ${y}`).join(";");
}

function Turn({ arm, layer }) {
  const t = ART.timing[arm];
  const pivot = ART.joints[arm][layer === "fore" ? "elbow" : "wrist"];
  return (
    <animateTransform
      attributeName="transform"
      type="rotate"
      values={rotateValues(t[layer], pivot)}
      keyTimes={t.times.join(";")}
      calcMode="spline"
      keySplines={Array(t.times.length - 1).fill(EASE).join(";")}
      begin={`${t.begin}s`}
      dur={`${t.dur}s`}
      fill="freeze"
    />
  );
}

function Stroke({ d, hand, detail, colors, stroke }) {
  return (
    <path
      d={d}
      stroke={hand ? colors.hand : colors.line}
      strokeWidth={detail ? stroke * DETAIL : stroke}
      vectorEffect="non-scaling-stroke"
    />
  );
}

/* Static drawing: every line is already clipped where something passes in front. */
function Still({ set, colors, stroke }) {
  return ["her", "him"].map((who) => (
    <g key={who} className={`ish-convo-person ish-convo-person--${who}`}>
      {Object.entries(set[who]).map(([kind, d]) => (
        <Stroke key={kind} d={d} hand={kind.startsWith("hand")} detail={kind.endsWith("Detail")} colors={colors} stroke={stroke} />
      ))}
    </g>
  ));
}

/* Lines that pass behind a moving arm are masked by that arm's moving outline. */
function Masked({ masks, ids, children }) {
  return masks.reduceRight((inner, m) => <g mask={`url(#${ids[m]})`}>{inner}</g>, children);
}

function Moving({ colors, stroke, ids }) {
  const draw = (items) =>
    items.map((it, i) => (
      <Masked key={i} masks={it.masks} ids={ids}>
        <Stroke {...it} colors={colors} stroke={stroke} />
      </Masked>
    ));
  return ["her", "him"].map((who) => {
    const person = ART.motion[who];
    return (
      <g key={who} className={`ish-convo-person ish-convo-person--${who}`}>
        {draw(person.still)}
        {Object.entries(person.arms).map(([arm, parts]) => (
          <g key={arm} className={`ish-convo-arm ish-convo-arm--${arm}`}>
            <Turn arm={arm} layer="fore" />
            {draw(parts.fore)}
            <g>
              <Turn arm={arm} layer="hand" />
              {draw(parts.hand)}
            </g>
          </g>
        ))}
      </g>
    );
  });
}

function ArmMasks({ ids }) {
  const [x, y, w, h] = ART.viewBox.split(" ").map(Number);
  return (
    <defs>
      {Object.entries(ART.masks).map(([arm, m]) => (
        <mask key={arm} id={ids[arm]} maskUnits="userSpaceOnUse" x={x - 20} y={y - 20} width={w + 40} height={h + 40}>
          <rect x={x - 20} y={y - 20} width={w + 40} height={h + 40} fill="#fff" />
          <g>
            <Turn arm={arm} layer="fore" />
            <path d={m.fore} fill="#000" />
            <g>
              <Turn arm={arm} layer="hand" />
              <path d={m.hand} fill="#000" />
            </g>
          </g>
        </mask>
      ))}
    </defs>
  );
}

export default function IsharaConversation({
  tone = "light",
  variant = "full",
  size = 48,
  stroke = 1.25,
  animate = false,
  title,
  className = "",
  ...props
}) {
  const colors = TONES[tone] || TONES.light;
  const labelled = Boolean(title);
  const nav = variant === "nav";
  const moving = animate && !nav;
  const svgRef = useRef(null);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const ids = Object.fromEntries(Object.keys(ART.masks).map((arm) => [arm, `ish-convo-${uid}-${arm}`]));

  // Start the SMIL timeline from zero when this instance mounts, so the
  // sequence plays in full however late the component appears.
  useEffect(() => {
    if (moving) svgRef.current?.setCurrentTime?.(0);
  }, [moving]);

  const viewBox = nav ? ART.navViewBox : ART.viewBox;
  const [, , vw, vh] = viewBox.split(" ").map(Number);

  return (
    <svg
      ref={svgRef}
      viewBox={viewBox}
      width={Math.round((size * vw) / vh)}
      height={size}
      className={`ish-convo ${nav ? "ish-convo--nav" : ""} ${moving ? "is-animated" : ""} ${className}`.replace(/\s+/g, " ").trim()}
      role={labelled ? "img" : undefined}
      aria-label={labelled ? title : undefined}
      aria-hidden={labelled ? undefined : true}
      focusable="false"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      {moving ? (
        <>
          <ArmMasks ids={ids} />
          <Moving colors={colors} stroke={stroke} ids={ids} />
        </>
      ) : (
        <Still set={nav ? ART.nav : ART.still} colors={colors} stroke={stroke} />
      )}
    </svg>
  );
}
