import { useEffect, useRef } from "react";

/**
 * ISHARA AI brand illustration ("Fine line"): two people in conversation in
 * sign. She signs near her face and with an open hand; he answers with a
 * raised index finger and an upturned palm. Lines are deep green (ivory on
 * dark surfaces); only the hands carry the vermilion accent.
 *
 * Each forearm and its hand form one group that pivots at the elbow, so the
 * opening animation moves whole arms and a hand never detaches from its wrist.
 *
 * tone="light" → green line for ivory/light surfaces
 * tone="dark"  → ivory line for green/dark surfaces
 * stroke       → line weight in screen pixels (non-scaling)
 * animate      → play the opening sequence once (see brand-logo.css)
 */
const TONES = {
  light: { line: "#2f5d46", hand: "#e8553f" },
  dark: { line: "#fbf3e2", hand: "#ef6a55" },
};

const WOMAN = [
  "M71 43 C67 36 56 35 50 41 C45 46 46 54 44 60 C42 66 44 73 49 75 C52 76 54 73 56 74 C58 76 62 77 64 74",
  "M71 43 C73 45 74 47.5 74 50",
  "M58 44 C61 50 60 57 62 63",
  "M52 47 C50 53 51 60 49 66",
  "M65 41 C68 43 69.6 46 70 49",
  "M74 50 C75 53 76 55 76.4 57 C77 59 79 61 79.4 62.4 C79.4 63.4 78 63.6 77.4 64 C77.8 65.6 77.4 67 76.8 67.8 C77.2 69.6 76.6 71.6 74.8 73 C73 74.2 70.6 74.4 68.6 73.4",
  "M64 58 C66 57 67.5 59 66.8 61.5 C66.2 63 65 63 64.4 62",
  "M64 74 C64.6 77.6 64.4 80.6 63.6 83.4",
  "M71.6 74.2 C71.8 77.4 72.4 80 73.6 82.4",
  "M63.6 83.4 C56 84.4 50 87.6 47.4 93.4 C45.4 99 45.6 108 46.4 118 C47.2 130 45.6 146 44.6 162",
  "M73.6 82.4 C78 83.4 81 85 83 88",
  "M84 128 C84 140 85 152 86 162",
  "M83.5 88 C86.5 96 88.4 106 86.6 116",
];

const MAN = [
  "M128 47 C127 41 133 35 141 35 C148 35 153 39 154 45 C155 50 153 55 152 58",
  "M128 47 C130.5 45 133.5 45 136 46.4",
  "M136 37 C139 40 144 41 147 40",
  "M152 58 C150.6 56 149.6 53 150 50",
  "M128 47 C126.6 50 126.2 53 125.8 55 C125 57 123.2 59.4 123 60.8 C123 61.8 124.6 62 125.2 62.4 C124.8 64 125.2 65.4 125.8 66.2 C125.4 68 126 70 127.6 71.4 C129.6 72.8 132.4 73 134.6 72",
  "M140 55 C138 54.4 136.8 56.4 137.4 58.6 C138 60.4 139.4 60.6 140 60",
  "M130 72.6 C130.4 76 130 79 129.2 81.6",
  "M146 64 C146 70 147 75 148.6 78",
  "M148.6 78 C155 79 160.6 82 163 88 C165 94 165 104 164.4 116 C163.8 130 165 146 165.6 162",
  "M129.2 81.6 C124 82.6 120 85 118 90 C115.4 98 114.6 108 116.4 116",
  "M117 142 C116.6 150 116.4 156 116.6 162",
  "M131 80.6 L137 92 L143.4 79",
];

/* Forearm (line colour) + hand (accent) per arm, with the elbow as pivot. */
const ARMS = [
  {
    key: "w-near",
    forearm: [
      "M80 118 C79 108 78 98 77 88",
      "M86.6 116 C85.4 108 84.4 98 83 90",
      "M80 118 C81 121.4 85.8 121 86.6 116",
    ],
    hand: [
      "M77 88 C76 84 75.6 80 76.4 77 C76.8 74 77 71 77.6 69 C78 67.6 79.6 67.8 79.6 69.4 C79.6 72 79.6 74 80 76 C80.4 73 80.8 70 81.4 68.4 C82 67 83.6 67.4 83.4 69 C83 72 82.8 75 83 77 C83.4 75 84 72.6 84.8 71.4 C85.6 70.4 86.8 71 86.4 72.4 C85.8 75 85.4 78 85 80 C85.8 79 86.6 78 87.2 77.6 C88 77.2 88.6 78 88.2 78.8 C87 81 85.6 84 83 90",
      "M77 84 C75.6 82 74.6 79.6 74.4 77.6 C74.2 76.4 75.4 76 76 77",
    ],
  },
  {
    key: "w-far",
    forearm: [
      "M86 124 C89 116 92 110 94 104",
      "M91 126 C94 118 96 112 99.6 106",
      "M86 124 C86.6 127 90 128 91 126",
    ],
    hand: [
      "M94 104 C93.2 100.6 93 97.6 93.6 95 C93.2 92 92.6 89 92.4 86.6 C92.2 85 93.8 84.6 94.2 86 C94.8 88.4 95.2 91 95.6 93 C95.6 90 95.6 86.6 96 84.2 C96.2 82.6 97.8 82.6 97.8 84.2 C97.8 87 97.8 90 97.8 92.8 C98.2 90.4 98.8 88 99.6 86.4 C100.2 85 101.6 85.4 101.4 86.8 C101 89.4 100.4 92 100 94.4 C100.8 93 101.8 91.8 102.6 91.4 C103.6 91 104.2 92 103.6 93 C102.4 95 101.4 97 100.8 99 C102 98.6 103.6 98.2 104.8 98.4 C106 98.6 106 100 105 100.4 C103 101.4 101.4 103.4 99.6 106",
    ],
  },
  {
    key: "m-index",
    forearm: [
      "M116.4 116 C117.6 108 119.4 100 120.6 92",
      "M122.4 119 C123.6 110 125 100 126.4 92",
      "M116.4 116 C116.4 120 121 121.6 122.4 119",
    ],
    hand: [
      "M120.6 92 C118.6 89.6 118 86.4 118.8 83.6 C119.4 81.6 120.4 80.6 121.4 80.2 C121.2 77 120.9 73.6 120.6 70.8 C120.4 69 122.6 68.4 123 70.2 C123.4 73.4 123.7 76.8 123.8 80 C125.4 79.4 127.4 79.8 128.2 81.4 C129.2 83.4 129 86.4 128 88.6 C127.4 90 126.8 91 126.4 92",
      "M123.8 83.2 C125.2 83 126.8 83.4 128 84",
      "M123.6 86.4 C125 86.4 126.6 86.8 127.8 87.2",
      "M119.2 86.8 C120.8 87.6 122.8 87.2 123.8 86.2",
    ],
  },
  {
    key: "m-palm",
    forearm: [
      "M146 136 C140 134 134 132 128 130.6",
      "M146 142 C140 140 134 138.4 128.4 137",
      "M146 136 C149 137 149.4 141 146 142",
    ],
    hand: [
      "M128 130.6 C125.6 130 123.6 128.6 122.6 127 C122 126 120.6 126.2 120.8 127.4 C121 128.6 121.8 129.6 122.2 130.4 L114 131 C112 131.2 111.6 133.2 113.2 133.8 C117 135 122 136.4 128.4 137",
      "M114.6 132.4 C117 132.4 119 132.6 121 133",
    ],
  },
];

/*
 * Opening sequence: each arm makes one small, natural movement about its
 * elbow, then returns exactly to the static pose (values end at 0).
 * SMIL is used so the pivot can be given in the drawing's own coordinates.
 */
const ARM_MOTION = {
  "w-near": { pivot: "83.3 119", begin: "1.25s", dur: "1.1s", angles: [0, -3.5, 0], times: "0;0.45;1" },
  "w-far": { pivot: "88.5 126.5", begin: "1.05s", dur: "1.6s", angles: [0, -6, 3, 0], times: "0;0.35;0.7;1" },
  "m-index": { pivot: "119.4 120", begin: "1.9s", dur: "1.1s", angles: [0, 4, 0], times: "0;0.45;1" },
  "m-palm": { pivot: "147.5 139", begin: "2.15s", dur: "1.2s", angles: [0, 5, 0], times: "0;0.5;1" },
};

function ArmMotion({ arm }) {
  const m = ARM_MOTION[arm];
  const values = m.angles.map((a) => `${a} ${m.pivot}`).join(";");
  const segments = m.angles.length - 1;
  return (
    <animateTransform
      attributeName="transform"
      type="rotate"
      values={values}
      keyTimes={m.times}
      calcMode="spline"
      keySplines={Array(segments).fill("0.42 0 0.58 1").join(";")}
      begin={m.begin}
      dur={m.dur}
      fill="freeze"
    />
  );
}

function Lines({ paths, color }) {
  return (
    <g stroke={color}>
      {paths.map((d) => (
        <path key={d} d={d} vectorEffect="non-scaling-stroke" />
      ))}
    </g>
  );
}

export default function IsharaConversation({
  tone = "light",
  size = 48,
  stroke = 1.25,
  animate = false,
  title,
  className = "",
  ...props
}) {
  const colors = TONES[tone] || TONES.light;
  const labelled = Boolean(title);
  const svgRef = useRef(null);

  // Start the SMIL timeline from zero when this instance mounts, so the
  // sequence plays in full however late the component appears.
  useEffect(() => {
    if (animate) svgRef.current?.setCurrentTime?.(0);
  }, [animate]);

  return (
    <svg
      ref={svgRef}
      viewBox="40 34 130 130"
      width={size}
      height={size}
      className={`ish-convo ${animate ? "is-animated" : ""} ${className}`.trim()}
      role={labelled ? "img" : undefined}
      aria-label={labelled ? title : undefined}
      aria-hidden={labelled ? undefined : true}
      focusable="false"
      fill="none"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <g className="ish-convo-person ish-convo-person--her">
        <Lines paths={WOMAN} color={colors.line} />
        {ARMS.slice(0, 2).map((arm) => (
          <g key={arm.key} className={`ish-convo-arm ish-convo-arm--${arm.key}`}>
            {animate && <ArmMotion arm={arm.key} />}
            <Lines paths={arm.forearm} color={colors.line} />
            <Lines paths={arm.hand} color={colors.hand} />
          </g>
        ))}
      </g>
      <g className="ish-convo-person ish-convo-person--him">
        <Lines paths={MAN} color={colors.line} />
        {ARMS.slice(2).map((arm) => (
          <g key={arm.key} className={`ish-convo-arm ish-convo-arm--${arm.key}`}>
            {animate && <ArmMotion arm={arm.key} />}
            <Lines paths={arm.forearm} color={colors.line} />
            <Lines paths={arm.hand} color={colors.hand} />
          </g>
        ))}
      </g>
    </svg>
  );
}
