/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { memo, useEffect, useState } from "react";
import { motion, useMotionValue, useTransform } from "motion/react";
import { ISHARA_CINEMATIC_EASE, ISHARA_EASE } from "../ds/MotionPrimitives";

/**
 * Natural recording timer hook: smoothly ticks seconds
 * e.g. 00:04 -> 00:05 -> 00:06 -> ...
 * Strictly illustrative; does not access any camera devices.
 */
function useRecordingTimer(reduced) {
  const [seconds, setSeconds] = useState(4);

  useEffect(() => {
    if (reduced) return undefined;
    const interval = setInterval(() => {
      setSeconds((prev) => (prev >= 9 ? 1 : prev + 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [reduced]);

  return `00:0${seconds}`;
}

/**
 * Common SVG Definitions for soft elevation shadows and gradients
 */
function SceneDefs() {
  return (
    <defs>
      <filter id="ds-shadow-card" x="-10%" y="-10%" width="124%" height="124%">
        <feDropShadow dx="0" dy="3" stdDeviation="4" floodColor="#193445" floodOpacity="0.07" />
        <feDropShadow dx="0" dy="1" stdDeviation="1.5" floodColor="#193445" floodOpacity="0.04" />
      </filter>

      <filter id="ds-shadow-sm" x="-12%" y="-12%" width="128%" height="128%">
        <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#193445" floodOpacity="0.06" />
      </filter>

      <linearGradient id="ds-grad-card" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#FFFFFF" />
        <stop offset="100%" stopColor="#FBF9F5" />
      </linearGradient>

      <linearGradient id="ds-grad-silhouette" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="rgba(25, 52, 69, 0.09)" />
        <stop offset="100%" stopColor="rgba(25, 52, 69, 0.14)" />
      </linearGradient>

      <linearGradient id="ds-grad-hand" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="rgba(30, 142, 118, 0.22)" />
        <stop offset="100%" stopColor="rgba(30, 142, 118, 0.12)" />
      </linearGradient>

      <linearGradient id="ds-grad-bar-blue" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#193445" />
        <stop offset="100%" stopColor="#2A4B5E" />
      </linearGradient>

      <linearGradient id="ds-grad-bar-teal" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#1E8E76" />
        <stop offset="100%" stopColor="#25A98D" />
      </linearGradient>

      <linearGradient id="ds-grad-bar-yellow" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#F2C044" />
        <stop offset="100%" stopColor="#F8D36D" />
      </linearGradient>
    </defs>
  );
}

/**
 * Step 01 Scene:
 * Illustrative camera recording process with gentle scale and fade-in.
 * REC indicator pulses subtly.
 * Recording timer animates naturally.
 * Upload file illustration enters with a slight delay.
 */
function Step01Scene({ reduced, scrollProgress }) {
  const timerText = useRecordingTimer(reduced);
  const fallback = useMotionValue(1);
  const progress = scrollProgress ?? fallback;

  const cardParallaxY = useTransform(progress, [0, 0.4], reduced ? [0, 0] : [12, 0]);
  const uploadShiftX = useTransform(progress, [0.06, 0.4], reduced ? [0, 0] : [14, 0]);

  return (
    <svg
      className="ds-wf-scene-svg"
      viewBox="0 0 380 230"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Camera recording demonstration with naturally connected signer silhouette and secondary upload card"
    >
      <SceneDefs />

      {/* --- Main Visual: Camera Viewport --- */}
      <motion.g
        initial={reduced ? false : { opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        style={reduced ? undefined : { y: cardParallaxY }}
        transition={{ duration: reduced ? 0.01 : 0.5, delay: 0.1, ease: ISHARA_CINEMATIC_EASE }}
      >
        <g filter="url(#ds-shadow-card)">
          <rect
            x="18"
            y="18"
            width="236"
            height="166"
            rx="12"
            fill="url(#ds-grad-card)"
            stroke="#193445"
            strokeWidth="1.5"
          />
        </g>

        {/* Camera top notch */}
        <rect
          x="122"
          y="18"
          width="28"
          height="5"
          rx="2.5"
          fill="#193445"
        />

        {/* Viewport Header: Status Badges */}
        <g filter="url(#ds-shadow-sm)">
          <rect
            x="30"
            y="28"
            width="54"
            height="20"
            rx="10"
            fill="rgba(226, 75, 74, 0.08)"
            stroke="rgba(226, 75, 74, 0.3)"
            strokeWidth="1"
          />
          {/* Subtle pulsing REC dot */}
          <motion.circle
            cx="41"
            cy="38"
            r="3.5"
            fill="#E24B4A"
            animate={reduced ? {} : { opacity: [1, 0.3, 1], scale: [1, 1.25, 1] }}
            style={{ transformOrigin: "41px 38px" }}
            transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
          />
          <text
            x="49"
            y="41.5"
            fill="#193445"
            fontSize="10"
            fontWeight="700"
            fontFamily="var(--font-sans, 'DM Sans', sans-serif)"
            letterSpacing="0.05em"
          >
            REC
          </text>
        </g>

        {/* Naturally animating timer pill */}
        <rect
          x="194"
          y="28"
          width="48"
          height="20"
          rx="10"
          fill="rgba(25, 52, 69, 0.05)"
          stroke="rgba(25, 52, 69, 0.12)"
          strokeWidth="1"
        />
        <text
          x="218"
          y="41.5"
          textAnchor="middle"
          fill="#193445"
          fontSize="10.5"
          fontWeight="600"
          fontFamily="monospace"
          letterSpacing="0.02em"
        >
          {timerText}
        </text>

        {/* Optical Framing Corners */}
        <path
          d="M 34 68 L 34 56 L 46 56 M 226 56 L 238 56 L 238 68 M 34 148 L 34 160 L 46 160 M 226 160 L 238 160 L 238 148"
          stroke="#1E8E76"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Center alignment crosshair hairlines */}
        <line
          x1="131"
          y1="82"
          x2="141"
          y2="82"
          stroke="#1E8E76"
          strokeWidth="1.2"
          strokeLinecap="round"
          opacity="0.75"
        />
        <line
          x1="136"
          y1="77"
          x2="136"
          y2="87"
          stroke="#1E8E76"
          strokeWidth="1.2"
          strokeLinecap="round"
          opacity="0.75"
        />

        {/* Naturally Connected Human Silhouette */}
        <g>
          {/* Torso & Shoulders */}
          <path
            d="M 94 172 
               C 92 144, 88 126, 102 110 
               C 112 99, 126 97, 136 97 
               C 146 97, 160 99, 170 110 
               C 184 126, 180 144, 178 172 Z"
            fill="url(#ds-grad-silhouette)"
            stroke="#193445"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />

          {/* Left Arm & Forearm curving up to chest level */}
          <path
            d="M 102 110 
               C 86 116, 78 132, 82 146 
               C 85 154, 94 150, 100 140 
               C 106 130, 112 124, 116 122"
            fill="none"
            stroke="#193445"
            strokeWidth="1.6"
            strokeLinecap="round"
          />

          {/* Right Arm & Forearm curving up to chest level */}
          <path
            d="M 170 110 
               C 186 116, 194 132, 190 146 
               C 187 154, 178 150, 172 140 
               C 166 130, 160 124, 156 122"
            fill="none"
            stroke="#193445"
            strokeWidth="1.6"
            strokeLinecap="round"
          />

          {/* Neck & Head */}
          <path
            d="M 130 84 L 130 98 L 142 98 L 142 84 Z"
            fill="url(#ds-grad-silhouette)"
            stroke="#193445"
            strokeWidth="1.3"
          />
          <ellipse
            cx="136"
            cy="71"
            rx="15"
            ry="18"
            fill="url(#ds-grad-silhouette)"
            stroke="#193445"
            strokeWidth="1.5"
          />

          {/* Clearly Distinguishable Signing Hands */}
          <g filter="url(#ds-shadow-sm)">
            <path
              d="M 116 122 
                 C 114 116, 110 112, 108 106 
                 C 107 103, 111 101, 113 104 
                 C 116 107, 120 111, 122 107 
                 C 123 105, 126 106, 125 109 
                 C 123 114, 126 120, 122 124 Z"
              fill="url(#ds-grad-hand)"
              stroke="#1E8E76"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </g>
          <g filter="url(#ds-shadow-sm)">
            <path
              d="M 156 122 
                 C 158 116, 162 112, 164 106 
                 C 165 103, 161 101, 159 104 
                 C 156 107, 152 111, 150 107 
                 C 149 105, 146 106, 147 109 
                 C 149 114, 146 120, 150 124 Z"
              fill="url(#ds-grad-hand)"
              stroke="#1E8E76"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </g>
        </g>
      </motion.g>

      {/* --- Secondary Visual: Video File Upload Alternative --- */}
      <motion.g
        initial={reduced ? false : { opacity: 0, x: 14 }}
        animate={{ opacity: 1, x: 0 }}
        style={reduced ? undefined : { x: uploadShiftX }}
        transition={{ duration: reduced ? 0.01 : 0.5, delay: 0.28, ease: ISHARA_CINEMATIC_EASE }}
      >
        <g filter="url(#ds-shadow-card)">
          <path
            d="M 276 46 C 276 41, 280 37, 285 37 L 334 37 L 354 57 L 354 145 C 354 150, 350 154, 345 154 L 285 154 C 280 154, 276 150, 276 145 Z"
            fill="url(#ds-grad-card)"
            stroke="#193445"
            strokeWidth="1.5"
          />
          <path
            d="M 334 37 L 334 57 L 354 57 Z"
            fill="rgba(25, 52, 69, 0.08)"
            stroke="#193445"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
        </g>

        <circle
          cx="315"
          cy="87"
          r="17"
          fill="rgba(30, 142, 118, 0.09)"
          stroke="#1E8E76"
          strokeWidth="1.4"
        />
        <path
          d="M 315 80 L 315 94 M 311 84 L 315 80 L 319 84"
          stroke="#1E8E76"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <text
          x="315"
          y="121"
          textAnchor="middle"
          fill="#193445"
          fontSize="10"
          fontWeight="700"
          fontFamily="var(--font-sans, 'DM Sans', sans-serif)"
        >
          MP4 · WebM
        </text>
        <text
          x="315"
          y="136"
          textAnchor="middle"
          fill="#718096"
          fontSize="8.5"
          fontWeight="500"
          fontFamily="var(--font-sans, 'DM Sans', sans-serif)"
        >
          or upload clip
        </text>

        {/* Connecting hairline with slider capsule */}
        <motion.path
          d="M 136 184 L 136 204 L 315 204 L 315 154"
          fill="none"
          stroke="rgba(25, 52, 69, 0.22)"
          strokeWidth="1.4"
          initial={reduced ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: reduced ? 0.01 : 0.6, delay: 0.35, ease: ISHARA_EASE }}
        />
        <motion.rect
          x="196"
          y="200"
          width="52"
          height="7"
          rx="3.5"
          fill="#F2C044"
          stroke="#193445"
          strokeWidth="0.8"
          initial={reduced ? false : { scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: reduced ? 0.01 : 0.45, delay: 0.45, ease: ISHARA_EASE }}
          style={{ transformOrigin: "222px 203.5px" }}
        />
      </motion.g>
    </svg>
  );
}

/**
 * Step 02 Scene:
 * Preview frame reveals smoothly.
 * Head and bilateral hand framing guides draw in progressively.
 * Hand trajectory line animates gently.
 * Scrubber progress indicator moves subtly.
 */
function Step02Scene({ reduced, scrollProgress }) {
  const fallback = useMotionValue(1);
  const progress = scrollProgress ?? fallback;

  // Progressive scroll-linked drawing of face and hand guides that reverses naturally on upward scroll
  const faceGuideLength = useTransform(progress, [0.15, 0.44], reduced ? [1, 1] : [0, 1]);
  const handGuidesLength = useTransform(progress, [0.24, 0.54], reduced ? [1, 1] : [0, 1]);
  const guideOpacity = useTransform(progress, [0.12, 0.32], reduced ? [0.75, 0.75] : [0, 0.75]);
  const scrubScrollShift = useTransform(progress, [0.18, 0.68], reduced ? [0, 0] : [-18, 24]);
  const scrubLineWidth = useTransform(progress, [0.18, 0.68], reduced ? [185, 185] : [160, 214]);

  return (
    <svg
      className="ds-wf-scene-svg"
      viewBox="0 0 380 230"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Video preview demonstration with recognizable face and hands inside subtle framing guides"
    >
      <SceneDefs />

      {/* --- Main Video Preview Player Frame --- */}
      <motion.g
        initial={reduced ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduced ? 0.01 : 0.5, delay: 0.15, ease: ISHARA_CINEMATIC_EASE }}
      >
        <g filter="url(#ds-shadow-card)">
          <rect
            x="18"
            y="18"
            width="344"
            height="166"
            rx="12"
            fill="url(#ds-grad-card)"
            stroke="#193445"
            strokeWidth="1.5"
          />
        </g>

        {/* Player Header Bar */}
        <g>
          <circle cx="34" cy="38" r="3.5" fill="#1E8E76" />
          <text
            x="44"
            y="41.5"
            fill="#193445"
            fontSize="11"
            fontWeight="600"
            fontFamily="var(--font-sans, 'DM Sans', sans-serif)"
          >
            Preview · Unmirrored
          </text>
          <rect
            x="302"
            y="28"
            width="48"
            height="20"
            rx="10"
            fill="rgba(25, 52, 69, 0.05)"
            stroke="rgba(25, 52, 69, 0.12)"
            strokeWidth="1"
          />
          <text
            x="326"
            y="41.5"
            textAnchor="middle"
            fill="#193445"
            fontSize="10.5"
            fontWeight="600"
            fontFamily="monospace"
          >
            00:08
          </text>
          <line
            x1="18"
            y1="52"
            x2="362"
            y2="52"
            stroke="rgba(25, 52, 69, 0.08)"
            strokeWidth="1"
          />
        </g>

        {/* Optical Framing Corners */}
        <path
          d="M 32 72 L 32 62 L 44 62 M 336 62 L 348 62 L 348 72 M 32 148 L 32 158 L 44 158 M 336 158 L 348 158 L 348 148"
          stroke="#1E8E76"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Alignment Hairlines */}
        <line
          x1="130"
          y1="56"
          x2="130"
          y2="162"
          stroke="rgba(25, 52, 69, 0.08)"
          strokeDasharray="3 4"
        />
        <line
          x1="250"
          y1="56"
          x2="250"
          y2="162"
          stroke="rgba(25, 52, 69, 0.08)"
          strokeDasharray="3 4"
        />
        <line
          x1="32"
          y1="108"
          x2="348"
          y2="108"
          stroke="rgba(25, 52, 69, 0.06)"
          strokeDasharray="3 4"
        />

        {/* --- Face Framing Guide (Progressive Scroll-Linked Draw-In) --- */}
        <motion.ellipse
          cx="190"
          cy="78"
          rx="26"
          ry="30"
          fill="none"
          stroke="#1E8E76"
          strokeWidth="1.3"
          strokeDasharray="4 4"
          style={reduced ? { opacity: 0.7 } : { pathLength: faceGuideLength, opacity: guideOpacity }}
        />

        {/* --- Hand Framing Guides (Progressive Scroll-Linked Draw-In) --- */}
        <motion.rect
          x="78"
          y="96"
          width="50"
          height="50"
          rx="8"
          fill="none"
          stroke="#1E8E76"
          strokeWidth="1.3"
          strokeDasharray="4 4"
          style={reduced ? { opacity: 0.7 } : { pathLength: handGuidesLength, opacity: guideOpacity }}
        />
        <motion.rect
          x="252"
          y="96"
          width="50"
          height="50"
          rx="8"
          fill="none"
          stroke="#1E8E76"
          strokeWidth="1.3"
          strokeDasharray="4 4"
          style={reduced ? { opacity: 0.7 } : { pathLength: handGuidesLength, opacity: guideOpacity }}
        />

        {/* --- Recognizable Human Form --- */}
        <g>
          {/* Upper Torso & Shoulders */}
          <path
            d="M 144 172 
               C 140 148, 134 130, 150 114 
               C 162 102, 178 100, 190 100 
               C 202 100, 218 102, 230 114 
               C 246 130, 240 148, 236 172 Z"
            fill="url(#ds-grad-silhouette)"
            stroke="#193445"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />

          {/* Connected Arms leading into Hand Zones */}
          <path
            d="M 150 114 C 130 120, 114 126, 102 136"
            fill="none"
            stroke="#193445"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M 230 114 C 250 120, 266 126, 278 136"
            fill="none"
            stroke="#193445"
            strokeWidth="1.6"
            strokeLinecap="round"
          />

          {/* Recognizable Face with expression cues */}
          <path
            d="M 184 90 L 184 102 L 196 102 L 196 90 Z"
            fill="url(#ds-grad-silhouette)"
            stroke="#193445"
            strokeWidth="1.3"
          />
          <ellipse
            cx="190"
            cy="76"
            rx="16"
            ry="19"
            fill="url(#ds-grad-silhouette)"
            stroke="#193445"
            strokeWidth="1.5"
          />
          <path
            d="M 183 73 Q 190 71 197 73"
            stroke="rgba(25, 52, 69, 0.45)"
            strokeWidth="1.3"
            strokeLinecap="round"
          />
          <circle cx="187" cy="73" r="1.2" fill="#193445" />
          <circle cx="193" cy="73" r="1.2" fill="#193445" />

          {/* Recognizable Left Hand inside Left Guide Box */}
          <g filter="url(#ds-shadow-sm)">
            <path
              d="M 102 136 
                 C 98 130, 92 124, 91 116 
                 C 90 112, 95 110, 97 114 
                 C 99 117, 104 120, 105 114 
                 C 106 111, 110 112, 109 116 
                 C 108 122, 112 128, 108 134 Z"
              fill="url(#ds-grad-hand)"
              stroke="#1E8E76"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </g>

          {/* Recognizable Right Hand inside Right Guide Box */}
          <g filter="url(#ds-shadow-sm)">
            <path
              d="M 278 136 
                 C 282 130, 288 124, 289 116 
                 C 290 112, 285 110, 283 114 
                 C 281 117, 276 120, 275 114 
                 C 274 111, 270 112, 271 116 
                 C 272 122, 268 128, 272 134 Z"
              fill="url(#ds-grad-hand)"
              stroke="#1E8E76"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </g>
        </g>

        {/* --- Hand Movement Trajectory Line (Animates gently) --- */}
        <path
          d="M 72 128 C 114 68, 160 76, 190 98 C 220 120, 266 70, 308 92"
          fill="none"
          stroke="rgba(30, 142, 118, 0.35)"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <motion.path
          d="M 72 128 C 114 68, 160 76, 190 98 C 220 120, 266 70, 308 92"
          fill="none"
          stroke="#1E8E76"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray="32 180"
          animate={reduced ? {} : { strokeDashoffset: [212, 0] }}
          transition={{
            duration: 3.8,
            repeat: Infinity,
            ease: "easeInOut",
            repeatDelay: 0.6,
          }}
        />

        {/* --- Scrubber / Playback Bar with subtle movement --- */}
        <line
          x1="32"
          y1="204"
          x2="348"
          y2="204"
          stroke="rgba(25, 52, 69, 0.16)"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <motion.line
          x1="32"
          y1="204"
          y2="204"
          stroke="#1E8E76"
          strokeWidth="2.5"
          strokeLinecap="round"
          style={reduced ? { x2: 185 } : { x2: scrubLineWidth }}
        />
        <motion.g
          filter="url(#ds-shadow-sm)"
          style={reduced ? undefined : { x: scrubScrollShift }}
        >
          <rect
            x="162"
            y="199"
            width="50"
            height="10"
            rx="5"
            fill="#F2C044"
            stroke="#193445"
            strokeWidth="1"
          />
        </motion.g>
      </motion.g>
    </svg>
  );
}

/**
 * Step 03 Scene:
 * Reviewed clip appears reliably.
 * Directional motion connects clip to translation preview.
 * English and Urdu output elements reveal sequentially.
 * Clearly retains prominent Coming Soon status.
 */
function Step03Scene({ reduced, scrollProgress }) {
  const fallback = useMotionValue(1);
  const progress = scrollProgress ?? fallback;

  const flowShiftX = useTransform(progress, [0.35, 0.85], reduced ? [0, 0] : [0, 5]);
  const outputElevateY = useTransform(progress, [0.38, 0.82], reduced ? [0, 0] : [8, 0]);
  const outputOpacity = useTransform(progress, [0.38, 0.82], reduced ? [1, 1] : [0.75, 1]);

  return (
    <svg
      className="ds-wf-scene-svg"
      viewBox="0 0 380 230"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Conceptual flow from reviewed video clip to English and Urdu translation preview clearly labeled Coming Soon"
    >
      <SceneDefs />

      {/* --- Left: Reviewed Source Clip Thumbnail --- */}
      <motion.g
        initial={reduced ? false : { opacity: 0, x: -12 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: reduced ? 0.01 : 0.5, delay: 0.18, ease: ISHARA_EASE }}
      >
        <g filter="url(#ds-shadow-card)">
          <rect
            x="18"
            y="28"
            width="118"
            height="146"
            rx="10"
            fill="url(#ds-grad-card)"
            stroke="#193445"
            strokeWidth="1.5"
          />
        </g>

        {/* Clip Header Bar */}
        <circle
          cx="36"
          cy="46"
          r="8"
          fill="rgba(30, 142, 118, 0.12)"
          stroke="#1E8E76"
          strokeWidth="1.2"
        />
        <path
          d="M 34 42 L 40 46 L 34 50 Z"
          fill="#1E8E76"
        />
        <text
          x="122"
          y="49.5"
          textAnchor="end"
          fill="#718096"
          fontSize="9.5"
          fontWeight="600"
          fontFamily="monospace"
        >
          00:08
        </text>
        <line
          x1="18"
          y1="58"
          x2="136"
          y2="58"
          stroke="rgba(25, 52, 69, 0.08)"
          strokeWidth="1"
        />

        {/* Mini Silhouette inside clip */}
        <circle
          cx="77"
          cy="86"
          r="12"
          fill="url(#ds-grad-silhouette)"
          stroke="#193445"
          strokeWidth="1.2"
        />
        <path
          d="M 54 122 C 60 102, 94 102, 100 122 Z"
          fill="url(#ds-grad-silhouette)"
          stroke="#193445"
          strokeWidth="1.2"
        />
        <path
          d="M 46 108 Q 77 88 108 106"
          fill="none"
          stroke="#1E8E76"
          strokeWidth="1.8"
          strokeLinecap="round"
        />

        {/* Reviewed Clip Verified Status Pill */}
        <rect
          x="28"
          y="136"
          width="98"
          height="22"
          rx="11"
          fill="rgba(30, 142, 118, 0.09)"
          stroke="rgba(30, 142, 118, 0.3)"
          strokeWidth="1"
        />
        <path
          d="M 39 147 L 43 151 L 49 143"
          fill="none"
          stroke="#1E8E76"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <text
          x="77"
          y="150.5"
          textAnchor="middle"
          fill="#166052"
          fontSize="9.5"
          fontWeight="700"
          fontFamily="var(--font-sans, 'DM Sans', sans-serif)"
        >
          Reviewed Clip
        </text>
      </motion.g>

      {/* --- Center: Directional Motion Connector (Flow waves & warm yellow chevron) --- */}
      <g>
        {/* Upper flowing stream with subtle dash motion */}
        <motion.path
          d="M 142 86 C 158 76, 170 96, 186 86"
          fill="none"
          stroke="#1E8E76"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeDasharray="10 4"
          animate={reduced ? {} : { strokeDashoffset: [0, -28] }}
          transition={{ duration: 2.8, repeat: Infinity, ease: "linear" }}
        />
        {/* Lower flowing stream with subtle dash motion */}
        <motion.path
          d="M 142 102 C 158 92, 170 112, 186 102"
          fill="none"
          stroke="#2563EB"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeDasharray="8 4"
          animate={reduced ? {} : { strokeDashoffset: [0, -24] }}
          transition={{ duration: 2.6, repeat: Infinity, ease: "linear" }}
        />
        {/* Flow Chevron Arrow in warm yellow with subtle directional glide */}
        <motion.path
          d="M 190 89 L 200 94.5 L 190 100"
          fill="none"
          stroke="#F2C044"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          animate={reduced ? {} : { x: [0, 5, 0], opacity: [0.75, 1, 0.75] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
        />
      </g>

      {/* --- Right: Conceptual Translation Output Panel --- */}
      <motion.g
        initial={reduced ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        style={reduced ? undefined : { y: outputElevateY, opacity: outputOpacity }}
        transition={{ duration: reduced ? 0.01 : 0.5, delay: 0.25, ease: ISHARA_CINEMATIC_EASE }}
      >
        <g filter="url(#ds-shadow-card)">
          <rect
            x="208"
            y="20"
            width="154"
            height="162"
            rx="12"
            fill="url(#ds-grad-card)"
            stroke="#193445"
            strokeWidth="1.5"
          />
        </g>

        {/* Panel Header */}
        <text
          x="222"
          y="41"
          fill="#193445"
          fontSize="11.5"
          fontWeight="700"
          fontFamily="var(--font-sans, 'DM Sans', sans-serif)"
        >
          Translation
        </text>

        {/* Clear Coming Soon Tag — Always solid & visible */}
        <g filter="url(#ds-shadow-sm)">
          <rect
            x="286"
            y="29"
            width="66"
            height="18"
            rx="9"
            fill="rgba(30, 142, 118, 0.12)"
            stroke="#1E8E76"
            strokeWidth="1"
          />
          <text
            x="319"
            y="41.5"
            textAnchor="middle"
            fill="#166052"
            fontSize="8.5"
            fontWeight="700"
            fontFamily="var(--font-sans, 'DM Sans', sans-serif)"
          >
            Coming Soon
          </text>
        </g>

        <line
          x1="208"
          y1="53"
          x2="362"
          y2="53"
          stroke="rgba(25, 52, 69, 0.08)"
          strokeWidth="1"
        />

        {/* --- English Translation Preview --- */}
        <motion.g
          initial={reduced ? false : { opacity: 0, x: -8 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: reduced ? 0.01 : 0.45, delay: 0.35, ease: ISHARA_EASE }}
        >
          <rect
            x="222"
            y="62"
            width="24"
            height="13"
            rx="3"
            fill="rgba(25, 52, 69, 0.06)"
          />
          <text
            x="234"
            y="71.5"
            textAnchor="middle"
            fill="#718096"
            fontSize="8"
            fontWeight="700"
            fontFamily="var(--font-sans, 'DM Sans', sans-serif)"
          >
            EN
          </text>
          <text
            x="252"
            y="71.5"
            fill="#718096"
            fontSize="8.5"
            fontWeight="600"
            fontFamily="var(--font-sans, 'DM Sans', sans-serif)"
            letterSpacing="0.04em"
          >
            ENGLISH
          </text>

          {/* Structured translation preview bars */}
          <rect
            x="222"
            y="80"
            width="126"
            height="7"
            rx="3.5"
            fill="url(#ds-grad-bar-blue)"
          />
          <rect
            x="222"
            y="92"
            width="90"
            height="7"
            rx="3.5"
            fill="url(#ds-grad-bar-teal)"
          />
        </motion.g>

        <line
          x1="222"
          y1="108"
          x2="348"
          y2="108"
          stroke="rgba(25, 52, 69, 0.08)"
          strokeWidth="1"
        />

        {/* --- Urdu Translation Preview --- */}
        <motion.g
          initial={reduced ? false : { opacity: 0, x: -8 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: reduced ? 0.01 : 0.45, delay: 0.48, ease: ISHARA_EASE }}
        >
          <rect
            x="222"
            y="116"
            width="24"
            height="13"
            rx="3"
            fill="rgba(25, 52, 69, 0.06)"
          />
          <text
            x="234"
            y="125.5"
            textAnchor="middle"
            fill="#718096"
            fontSize="8"
            fontWeight="700"
            fontFamily="var(--font-sans, 'DM Sans', sans-serif)"
          >
            UR
          </text>
          <text
            x="252"
            y="125.5"
            fill="#718096"
            fontSize="8.5"
            fontWeight="600"
            fontFamily="var(--font-sans, 'DM Sans', sans-serif)"
            letterSpacing="0.04em"
          >
            URDU · اردو
          </text>

          {/* Authentic Urdu wordmark: اشارہ */}
          <text
            x="348"
            y="150"
            textAnchor="end"
            fill="#1E8E76"
            fontSize="22"
            fontWeight="700"
            fontFamily="system-ui, -apple-system, 'Noto Nastaliq Urdu', serif"
          >
            اشارہ
          </text>

          {/* Structured translated Urdu lines */}
          <rect
            x="222"
            y="136"
            width="74"
            height="7"
            rx="3.5"
            fill="url(#ds-grad-bar-yellow)"
          />
          <rect
            x="222"
            y="148"
            width="62"
            height="6"
            rx="3"
            fill="rgba(25, 52, 69, 0.18)"
          />
        </motion.g>
      </motion.g>

      {/* --- Bottom connecting baseline & teal accent --- */}
      <line
        x1="18"
        y1="204"
        x2="362"
        y2="204"
        stroke="rgba(25, 52, 69, 0.16)"
        strokeWidth="1.5"
      />
      <line
        x1="228"
        y1="204"
        x2="322"
        y2="204"
        stroke="#1E8E76"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

const WORKFLOW_STEPS = [
  {
    num: "01",
    numColorClass: "ds-num--blue",
    title: "Choose camera or video",
    badge: null,
    description:
      "Record a live signing clip directly in your browser or choose a previously recorded MP4, WebM, or AVI file from your device.",
    SceneComponent: Step01Scene,
  },
  {
    num: "02",
    numColorClass: "ds-num--teal",
    title: "Review before you submit",
    badge: null,
    description:
      "Play back your recording in a clear, unobstructed preview so your hands, face, and natural expression stay clearly visible.",
    SceneComponent: Step02Scene,
  },
  {
    num: "03",
    numColorClass: "ds-num--blue",
    title: "Translation when ready",
    badge: "Coming soon",
    description:
      "Reviewed clips are prepared for Pakistan Sign Language translation once processing connects—no hidden steps or guesswork.",
    SceneComponent: Step03Scene,
  },
];

function WorkflowStepColumn({ step, idx, reduced, scrollProgress }) {
  const fallback = useMotionValue(1);
  const progress = scrollProgress ?? fallback;

  // Progressive scroll-linked hairline for each step that advances and reverses naturally
  const ranges = [
    [0.05, 0.36],
    [0.32, 0.68],
    [0.64, 0.96],
  ];
  const hairlineScaleX = useTransform(progress, ranges[idx] || [0, 1], reduced ? [1, 1] : [0, 1]);

  const Scene = step.SceneComponent;

  return (
    <motion.article
      className="ds-wf-step-col"
      variants={{
        hidden: { opacity: reduced ? 1 : 0, y: reduced ? 0 : 20 },
        visible: {
          opacity: 1,
          y: 0,
          transition: {
            duration: reduced ? 0.01 : 0.55,
            ease: ISHARA_CINEMATIC_EASE,
          },
        },
      }}
    >
      {/* Header: Large Step Number with upward motion + Progressive Hairline */}
      <div className="ds-wf-step-header">
        <span className={`ds-wf-step-num ds-tabular ${step.numColorClass}`}>
          {step.num}
        </span>
        <motion.div
          className="ds-wf-step-hairline"
          aria-hidden="true"
          style={{
            transformOrigin: "left",
            scaleX: hairlineScaleX,
          }}
        />
      </div>

      {/* Illustration Stage: smooth entrance and elevation */}
      <div className="ds-wf-stage-frame">
        <Scene reduced={reduced} scrollProgress={scrollProgress} />
      </div>

      {/* Content: Title, Coming Soon Badge (if present), and Description */}
      <div className="ds-wf-step-body">
        <h3 className="ds-wf-step-title">{step.title}</h3>
        {step.badge && (
          <div className="ds-wf-step-badge">
            <span className="ds-wf-badge-dot" aria-hidden="true" />
            <span>{step.badge}</span>
          </div>
        )}
        <p className="ds-wf-step-desc">{step.description}</p>
      </div>
    </motion.article>
  );
}

export default memo(function WorkflowWalkthrough({ reduced = false, scrollProgress = null }) {
  return (
    <motion.div
      className="ds-wf-editorial-grid"
      initial={reduced ? false : "hidden"}
      whileInView="visible"
      viewport={{ once: true, amount: 0.15, margin: "0px 0px -60px 0px" }}
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: reduced ? 0 : 0.14,
            delayChildren: reduced ? 0 : 0.05,
          },
        },
      }}
    >
      {WORKFLOW_STEPS.map((step, idx) => (
        <WorkflowStepColumn
          key={step.num}
          step={step}
          idx={idx}
          reduced={reduced}
          scrollProgress={scrollProgress}
        />
      ))}
    </motion.div>
  );
});
