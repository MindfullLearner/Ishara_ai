/**
 * ISHARA AI brand mark — a speech bubble with a raised index finger forming
 * an "i": the yellow dot is the dot of the i, the teal stroke is the gesture.
 *
 * tone="brand"   → blue bubble (for light surfaces)
 * tone="inverse" → white bubble (for blue/dark surfaces)
 */
const TONES = {
  brand: { bubble: "#0B84B4", finger: "#FFFFFF", dot: "#FFD84D", gesture: "#2FC7A3" },
  inverse: { bubble: "#FFFFFF", finger: "#0B84B4", dot: "#FFD84D", gesture: "#2FC7A3" },
};

export default function IsharaMark({
  size = 32,
  tone = "brand",
  title,
  className = "",
  ...props
}) {
  const colors = TONES[tone] || TONES.brand;
  const labelled = Boolean(title);

  return (
    <svg
      viewBox="0 0 72 78"
      width={size}
      height={(size * 78) / 72}
      className={`ish-mark ${className}`.trim()}
      role={labelled ? "img" : undefined}
      aria-label={labelled ? title : undefined}
      aria-hidden={labelled ? undefined : true}
      focusable="false"
      {...props}
    >
      <rect x="0" y="0" width="72" height="62" rx="18" fill={colors.bubble} />
      <path d="M10 52 L8 76 L32 60 Z" fill={colors.bubble} />
      <rect x="30" y="23" width="11" height="28" rx="5.5" fill={colors.finger} />
      <rect x="39" y="35" width="13" height="17" rx="6.5" fill={colors.finger} />
      <circle className="ish-mark-dot" cx="35.5" cy="14" r="5.5" fill={colors.dot} />
      <path
        className="ish-mark-gesture"
        d="M54 12 q9 7 4 18"
        fill="none"
        stroke={colors.gesture}
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}
