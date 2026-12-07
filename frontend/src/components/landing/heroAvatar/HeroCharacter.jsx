// Built-in hero character: an original, front-facing girl in a soft
// "animated film" style (vector, so it is tiny and sharp at any size).
// She always looks straight at the viewer. Used when no image assets
// exist in /avatar/hero/; real images replace her automatically.

export default function HeroCharacter({ waving = false, blinking = false, onWaveEnd }) {
  return (
    <svg
      className={`hero-char ${waving ? "is-waving" : ""} ${blinking ? "is-blinking" : ""}`.trim()}
      viewBox="24 52 352 388"
      preserveAspectRatio="xMidYMax meet"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id="hcSkin" cx="50%" cy="42%" r="62%">
          <stop offset="0%" stopColor="#f6d2b6" />
          <stop offset="62%" stopColor="#e9b592" />
          <stop offset="100%" stopColor="#d39a75" />
        </radialGradient>
        <linearGradient id="hcSkinNeck" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#c98d69" />
          <stop offset="45%" stopColor="#e2ab87" />
        </linearGradient>
        <linearGradient id="hcHair" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3d2b22" />
          <stop offset="100%" stopColor="#21150f" />
        </linearGradient>
        <linearGradient id="hcHairSheen" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="rgba(255,236,220,0)" />
          <stop offset="50%" stopColor="rgba(255,236,220,0.28)" />
          <stop offset="100%" stopColor="rgba(255,236,220,0)" />
        </linearGradient>
        <linearGradient id="hcTop" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#1fb0b9" />
          <stop offset="100%" stopColor="#0b7fae" />
        </linearGradient>
        <linearGradient id="hcSleeve" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#18a6b6" />
          <stop offset="100%" stopColor="#0d86ad" />
        </linearGradient>
        <radialGradient id="hcIris" cx="45%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#a06a3f" />
          <stop offset="55%" stopColor="#6a3f22" />
          <stop offset="100%" stopColor="#2c170c" />
        </radialGradient>
        <radialGradient id="hcBlush" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="rgba(238,120,112,0.5)" />
          <stop offset="100%" stopColor="rgba(238,120,112,0)" />
        </radialGradient>
        <radialGradient id="hcChinShadow" cx="50%" cy="0%" r="70%">
          <stop offset="0%" stopColor="rgba(120,60,40,0.35)" />
          <stop offset="100%" stopColor="rgba(120,60,40,0)" />
        </radialGradient>
        <clipPath id="hcEyeL">
          <ellipse cx="160" cy="190" rx="27" ry="24" />
        </clipPath>
        <clipPath id="hcEyeR">
          <ellipse cx="240" cy="190" rx="27" ry="24" />
        </clipPath>
      </defs>

      <g className="hc-figure">
        {/* back hair: long and straight, behind the shoulders */}
        <path
          d="M104 160 C 96 74, 304 74, 296 160 L 304 300 C 308 344, 300 378, 290 398 L 110 398 C 100 378, 92 344, 96 300 Z"
          fill="url(#hcHair)"
        />

        {/* body */}
        <path d="M66 440 C 66 374, 92 342, 152 326 L 248 326 C 308 342, 334 374, 334 440 Z" fill="url(#hcTop)" />
        <path d="M66 440 C 68 392, 84 362, 120 342" stroke="rgba(255,255,255,0.14)" strokeWidth="6" fill="none" strokeLinecap="round" />
        {/* neck */}
        <path d="M182 252 L 218 252 L 221 318 C 210 330, 190 330, 179 318 Z" fill="url(#hcSkinNeck)" />
        {/* collar (ivory) and a tiny yellow pin */}
        <path d="M170 318 L 200 350 L 230 318 L 246 326 L 214 372 L 200 356 L 186 372 L 154 326 Z" fill="#f6f1e6" />
        <path d="M200 356 L 200 440" stroke="rgba(0,60,80,0.18)" strokeWidth="2" />
        <circle cx="262" cy="362" r="5.5" fill="#ffd84d" />

        {/* her left arm (viewer's right), relaxed */}
        <path d="M296 338 C 324 352, 334 392, 336 440 L 298 440 C 296 404, 292 372, 284 352 Z" fill="url(#hcSleeve)" />

        {/* long front hair falling over the shoulders */}
        <path d="M106 176 C 98 252, 100 322, 118 382 C 130 394, 152 392, 156 374 C 146 318, 140 252, 134 192 Z" fill="url(#hcHair)" />
        <path d="M294 176 C 302 252, 300 322, 282 382 C 270 394, 248 392, 244 374 C 254 318, 260 252, 266 192 Z" fill="url(#hcHair)" />

        {/* head (floats a few px, never turns) */}
        <g className="hc-head">
          <path
            d="M200 78 C 258 78, 290 120, 288 180 C 287 222, 270 252, 238 270 C 222 280, 178 280, 162 270 C 130 252, 113 222, 112 180 C 110 120, 142 78, 200 78 Z"
            fill="url(#hcSkin)"
          />
          <ellipse cx="200" cy="262" rx="36" ry="10" fill="url(#hcChinShadow)" opacity="0.45" />

          {/* blush */}
          <ellipse cx="146" cy="228" rx="19" ry="11" fill="url(#hcBlush)" />
          <ellipse cx="254" cy="228" rx="19" ry="11" fill="url(#hcBlush)" />

          {/* brows */}
          <path d="M136 156 C 147 146, 166 144, 180 150" stroke="#3a2419" strokeWidth="5" strokeLinecap="round" fill="none" />
          <path d="M220 150 C 234 144, 253 146, 264 156" stroke="#3a2419" strokeWidth="5" strokeLinecap="round" fill="none" />

          {/* eyes: big, always looking straight ahead */}
          {[
            { cx: 160, clip: "hcEyeL" },
            { cx: 240, clip: "hcEyeR" },
          ].map(({ cx, clip }) => {
            const o = cx < 200 ? -1 : 1;
            return (
              <g key={cx}>
                <ellipse cx={cx} cy="190" rx="27" ry="24" fill="#fffdf9" />
                <g clipPath={`url(#${clip})`}>
                  <circle cx={cx} cy="193" r="18.5" fill="url(#hcIris)" />
                  <circle cx={cx} cy="193" r="8.5" fill="#140904" />
                  <circle cx={cx - 6} cy="185" r="5.5" fill="#ffffff" />
                  <circle cx={cx + 7} cy="200" r="2.5" fill="#ffffff" opacity="0.9" />
                  {/* eyelid for blinking */}
                  <rect className="hc-lid" x={cx - 30} y="164" width="60" height="52" fill="#e7b18d" />
                </g>
                {/* soft lower lid */}
                <path d={`M${cx - 20} 207 C ${cx - 8} 215, ${cx + 8} 215, ${cx + 20} 207`} stroke="#c98a68" strokeOpacity="0.45" strokeWidth="2" fill="none" strokeLinecap="round" />
                {/* upper lash line with an outward flick */}
                <path
                  d={`M${cx - 28 * o} 190 C ${cx - 22 * o} 168, ${cx + 22 * o} 166, ${cx + 28 * o} 184 L ${cx + 35 * o} 176`}
                  stroke="#24140c"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              </g>
            );
          })}

          {/* nose */}
          <path d="M195 222 C 198 228, 202 228, 205 222" stroke="#c07c5b" strokeWidth="3" strokeLinecap="round" fill="none" />

          {/* mouth: warm closed smile, a happy open smile while waving */}
          <path className="hc-smile" d="M180 244 C 189 255, 211 255, 220 244" stroke="#b4535b" strokeWidth="4.5" strokeLinecap="round" fill="none" />
          <g className="hc-smile-open">
            <path d="M178 243 C 186 266, 214 266, 222 243 C 212 249, 188 249, 178 243 Z" fill="#8f3640" />
            <path d="M183 246 C 191 250, 209 250, 217 246 L 215 251 C 207 255, 193 255, 185 251 Z" fill="#ffffff" />
            <path d="M190 259 C 196 262, 204 262, 210 259" stroke="#d9707a" strokeWidth="3" strokeLinecap="round" fill="none" />
          </g>

          {/* top hair: centre parting with soft curtains framing the face */}
          <path
            d="M200 70 C 138 68, 102 112, 102 184 L 116 184 C 122 132, 158 102, 200 98 C 242 102, 278 132, 284 184 L 298 184 C 298 112, 262 68, 200 70 Z"
            fill="url(#hcHair)"
          />
          <path d="M198 98 C 168 104, 138 130, 126 172 C 120 196, 118 214, 120 236 C 128 200, 146 160, 198 110 Z" fill="url(#hcHair)" />
          <path d="M202 98 C 232 104, 262 130, 274 172 C 280 196, 282 214, 280 236 C 272 200, 254 160, 202 110 Z" fill="url(#hcHair)" />
          <path d="M150 92 C 166 82, 182 80, 194 82" stroke="url(#hcHairSheen)" strokeWidth="7" strokeLinecap="round" fill="none" />
          <path d="M206 82 C 218 80, 234 82, 250 92" stroke="url(#hcHairSheen)" strokeWidth="7" strokeLinecap="round" fill="none" />
        </g>

        {/* her right arm (viewer's left): rests, then waves */}
        <g className="hc-arm" onAnimationEnd={(e) => e.animationName === "hc-shoulder" && onWaveEnd?.()}>
          <path d="M104 338 C 76 352, 66 392, 64 440 L 102 440 C 104 404, 108 372, 116 352 Z" fill="url(#hcSleeve)" className="hc-arm-rest" />
          <g className="hc-arm-raised">
            <circle cx="100" cy="336" r="19" fill="url(#hcSleeve)" />
            {/* upper arm from the shoulder (drawn pointing down; rotated in CSS) */}
            <path d="M82 334 L 118 334 L 114 410 L 86 410 Z" fill="url(#hcSleeve)" />
            <g className="hc-forearm">
              <circle cx="100" cy="407" r="15" fill="url(#hcSleeve)" />
              <path d="M86 404 L 114 404 L 109 470 L 91 470 Z" fill="url(#hcSleeve)" />
              <rect x="89" y="464" width="22" height="8" rx="3" fill="#f6f1e6" />
              {/* open hand, palm to the viewer, fingers along +y before rotation */}
              <g fill="#e7b18d">
                <ellipse cx="100" cy="486" rx="15" ry="17" />
                <rect x="86" y="490" width="7" height="24" rx="3.5" />
                <rect x="94" y="492" width="7" height="27" rx="3.5" />
                <rect x="102" y="491" width="7" height="25" rx="3.5" />
                <rect x="110" y="488" width="6" height="20" rx="3" />
                <rect x="80" y="474" width="7" height="20" rx="3.5" transform="rotate(35 83 476)" />
              </g>
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
}
