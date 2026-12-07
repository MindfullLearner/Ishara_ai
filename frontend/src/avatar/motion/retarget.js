// Retargeting: MediaPipe landmarks (pose world + hand world + face
// blendshapes) -> rig-independent motion frames, with joint limits and
// correct left/right handling. Pure math, unit-tested.
//
// Body space: x = signer's LEFT, y = up, z = forward (toward the camera).
// The avatar faces the viewer with the same axes, so the signer's right hand
// drives the avatar's right hand (it appears on the viewer's left, exactly
// like the signer in an un-mirrored video).

import { FACE_MORPHS, FINGERS } from "../rig/skeleton";
import {
  angleBetween,
  clamp,
  cross,
  deg,
  dot,
  mid,
  normalize,
  orthogonalize,
  rotateAround,
  scale,
  sub,
  toFrame,
} from "../math";
import { palmNormal } from "./handShapes";

const P = (pt) => [pt.x, pt.y, pt.z];

/** MediaPipe pose left/right index pairs. */
const POSE_PAIRS = [
  [1, 4], [2, 5], [3, 6], [7, 8], [9, 10], [11, 12], [13, 14], [15, 16],
  [17, 18], [19, 20], [21, 22], [23, 24], [25, 26], [27, 28], [29, 30], [31, 32],
];

const FINGER_CHAINS = {
  Thumb: [1, 2, 3, 4],
  Index: [5, 6, 7, 8],
  Middle: [9, 10, 11, 12],
  Ring: [13, 14, 15, 16],
  Little: [17, 18, 19, 20],
};

export const JOINT_LIMITS = {
  elbowMaxDeg: 150,
  fingerMaxDeg: [95, 110, 85], // MCP, PIP, DIP
  fingerBackDeg: 15, // how far a finger may bend backwards
  thumbMaxDeg: [60, 70, 80],
  head: { yaw: deg(50), pitch: deg(35), roll: deg(25) },
};

/** Undo a mirrored (selfie) video: flip x and swap anatomical left/right. */
export function unmirrorPose(points) {
  const flipped = points.map((p) => ({ ...p, x: -p.x }));
  const out = [...flipped];
  for (const [l, r] of POSE_PAIRS) {
    out[l] = flipped[r];
    out[r] = flipped[l];
  }
  return out;
}

export function bodyFrame(pose) {
  const ls = P(pose[11]);
  const rs = P(pose[12]);
  const lh = P(pose[23]);
  const rh = P(pose[24]);
  const x = normalize(sub(ls, rs), [1, 0, 0]);
  const up0 = normalize(sub(mid(ls, rs), mid(lh, rh)), [0, -1, 0]);
  const y = orthogonalize(up0, x, [0, -1, 0]);
  const z = normalize(cross(x, y));
  return { x, y, z };
}

/**
 * Pick which detected hand is the signer's left/right.
 * Prefer distance to the pose wrists in image space; fall back to labels.
 */
export function assignHands(hands, poseImage) {
  const result = { left: null, right: null };
  if (!hands?.length) return result;
  if (poseImage && hands.every((h) => h.wristImage)) {
    const lw = poseImage[15];
    const rw = poseImage[16];
    const d = (h, w) => Math.hypot(h.wristImage.x - w.x, h.wristImage.y - w.y);
    if (hands.length === 1) {
      const h = hands[0];
      result[d(h, lw) <= d(h, rw) ? "left" : "right"] = h;
    } else {
      const [a, b] = hands;
      const straight = d(a, lw) + d(b, rw);
      const swapped = d(a, rw) + d(b, lw);
      if (straight <= swapped) {
        result.left = a;
        result.right = b;
      } else {
        result.left = b;
        result.right = a;
      }
    }
    return result;
  }
  for (const h of hands) {
    if ((h.side === "left" || h.side === "right") && !result[h.side]) result[h.side] = h;
  }
  return result;
}

/** Limit the bend between a parent and a child direction. */
export function clampBend(parent, child, maxDeg, normal = null, maxBackDeg = null) {
  const a = angleBetween(parent, child);
  let limit = deg(maxDeg);
  if (normal && maxBackDeg !== null && dot(child, normal) < 0) limit = deg(maxBackDeg);
  if (a <= limit) return normalize(child);
  const axis = cross(parent, child);
  if (Math.hypot(...axis) < 1e-6) return normalize(child);
  return normalize(rotateAround(normalize(parent), axis, limit));
}

/** Apply anatomical joint limits to a frame (returns a new frame). */
export function applyJointLimits(frame) {
  const out = { ...frame, dirs: { ...frame.dirs } };
  for (const side of ["left", "right"]) {
    const up = out.dirs[`${side}UpperArm`];
    const low = out.dirs[`${side}LowerArm`];
    if (up && low) out.dirs[`${side}LowerArm`] = clampBend(up, low, JOINT_LIMITS.elbowMaxDeg);
    const hand = out.hands?.[side];
    if (!hand) continue;
    const normal = palmNormal(hand, side);
    for (const finger of FINGERS) {
      let parent = hand.fwd;
      for (let j = 1; j <= 3; j += 1) {
        const key = `${side}${finger}${j}`;
        const dir = out.dirs[key];
        if (!dir) break;
        const limited =
          finger === "Thumb"
            ? clampBend(parent, dir, JOINT_LIMITS.thumbMaxDeg[j - 1])
            : clampBend(parent, dir, JOINT_LIMITS.fingerMaxDeg[j - 1], normal, JOINT_LIMITS.fingerBackDeg);
        out.dirs[key] = limited;
        parent = limited;
      }
    }
  }
  if (out.head) {
    const L = JOINT_LIMITS.head;
    out.head = {
      yaw: clamp(out.head.yaw, -L.yaw, L.yaw),
      pitch: clamp(out.head.pitch, -L.pitch, L.pitch),
      roll: clamp(out.head.roll, -L.roll, L.roll),
    };
  }
  return out;
}

function handData(side, hand, frame) {
  const w = hand.world.map(P);
  const fwd = normalize(toFrame(sub(w[9], w[0]), frame));
  const sideV = orthogonalize(toFrame(sub(w[5], w[17]), frame), fwd, [side === "right" ? 1 : -1, 0, 0]);
  const dirs = {};
  for (const [finger, chain] of Object.entries(FINGER_CHAINS)) {
    for (let j = 0; j < 3; j += 1) {
      dirs[`${side}${finger}${j + 1}`] = normalize(toFrame(sub(w[chain[j + 1]], w[chain[j]]), frame));
    }
  }
  return { basis: { fwd, side: sideV }, dirs };
}

/**
 * input: {
 *   poseWorld: 33 x {x,y,z,visibility},   // PoseLandmarker worldLandmarks[0]
 *   poseImage?: 33 x {x,y},               // normalized image landmarks (for hand assignment)
 *   hands?: [{ world: 21 x {x,y,z}, side?: "left"|"right", wristImage?: {x,y} }],
 *   faceBlendshapes?: [{ categoryName, score }],
 * }
 * options: { mirrored: boolean, t: seconds }
 */
export function retargetFrame(input, { mirrored = false, t = 0 } = {}) {
  if (!input?.poseWorld || input.poseWorld.length < 25) return null;
  let pose = input.poseWorld;
  let poseImage = input.poseImage || null;
  let hands = input.hands || [];
  if (mirrored) {
    pose = unmirrorPose(pose);
    if (poseImage) poseImage = unmirrorPose(poseImage.map((p) => ({ ...p, x: p.x - 0.5 }))).map((p) => ({ ...p, x: p.x + 0.5 }));
    hands = hands.map((h) => ({
      ...h,
      side: h.side === "left" ? "right" : h.side === "right" ? "left" : h.side,
      world: h.world.map((p) => ({ ...p, x: -p.x })),
      wristImage: h.wristImage ? { ...h.wristImage, x: 1 - h.wristImage.x } : undefined,
    }));
  }

  const frame = bodyFrame(pose);
  const seg = (a, b) => normalize(toFrame(sub(P(pose[b]), P(pose[a])), frame));
  const out = {
    t,
    dirs: {
      leftUpperArm: seg(11, 13),
      leftLowerArm: seg(13, 15),
      rightUpperArm: seg(12, 14),
      rightLowerArm: seg(14, 16),
    },
    hands: {},
    face: {},
  };

  const assigned = assignHands(hands, poseImage);
  for (const side of ["left", "right"]) {
    if (!assigned[side]) continue;
    const { basis, dirs } = handData(side, assigned[side], frame);
    out.hands[side] = basis;
    Object.assign(out.dirs, dirs);
  }

  // Head from ears + nose (pitch is calibrated later per clip).
  const earL = P(pose[7]);
  const earR = P(pose[8]);
  const sideH = normalize(toFrame(sub(earL, earR), frame), [1, 0, 0]);
  const fwdH = orthogonalize(toFrame(sub(P(pose[0]), mid(earL, earR)), frame), sideH, [0, 0, 1]);
  out.head = {
    yaw: Math.atan2(fwdH[0], fwdH[2]),
    pitch: Math.atan2(fwdH[1], Math.hypot(fwdH[0], fwdH[2])),
    roll: Math.atan2(sideH[1], sideH[0]),
  };

  if (input.faceBlendshapes?.length) {
    const wanted = new Set(FACE_MORPHS);
    for (const c of input.faceBlendshapes) {
      if (wanted.has(c.categoryName)) out.face[c.categoryName] = clamp(c.score, 0, 1);
    }
    if (mirrored) {
      const swapped = {};
      for (const [k, v] of Object.entries(out.face)) {
        swapped[k.replace(/Left$/, "§").replace(/Right$/, "Left").replace(/§$/, "Right")] = v;
      }
      out.face = swapped;
    }
  }

  return applyJointLimits(out);
}

/** Subtract the clip's median head pitch/yaw so "looking at the camera" = neutral. */
export function calibrateHead(frames) {
  const heads = frames.map((f) => f.head).filter(Boolean);
  if (!heads.length) return frames;
  const median = (arr) => {
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };
  const p0 = median(heads.map((h) => h.pitch));
  const y0 = median(heads.map((h) => h.yaw));
  return frames.map((f) => (f.head ? { ...f, head: { ...f.head, pitch: f.head.pitch - p0, yaw: f.head.yaw - y0 } } : f));
}

export { scale };
