// Canonical skeleton used by every avatar (procedural or GLB) and by motion files.

export const FINGERS = ["Thumb", "Index", "Middle", "Ring", "Little"];
export const SIDES = ["left", "right"];

const finger = (side) => FINGERS.flatMap((f) => [1, 2, 3].map((i) => `${side}${f}${i}`));

/** Required bones, parents first. */
export const CANONICAL_BONES = [
  "hips",
  "spine",
  "chest",
  "neck",
  "head",
  "leftEye",
  "rightEye",
  ...SIDES.flatMap((s) => [`${s}Shoulder`, `${s}UpperArm`, `${s}LowerArm`, `${s}Hand`, ...finger(s)]),
];

/** Bones the player can live without (it degrades gracefully). */
export const OPTIONAL_BONES = new Set(["leftEye", "rightEye", "leftShoulder", "rightShoulder", "chest", "neck"]);

/** Segments driven by a direction in motion frames: bone -> tip bone. */
export function segmentList() {
  const list = [];
  for (const s of SIDES) {
    list.push([`${s}UpperArm`, `${s}LowerArm`]);
    list.push([`${s}LowerArm`, `${s}Hand`]);
    for (const f of FINGERS) {
      list.push([`${s}${f}1`, `${s}${f}2`]);
      list.push([`${s}${f}2`, `${s}${f}3`]);
      list.push([`${s}${f}3`, `${s}${f}3Tip`]);
    }
  }
  return list;
}

/** ARKit-style face blendshapes the player uses (subset). */
export const FACE_MORPHS = [
  "eyeBlinkLeft",
  "eyeBlinkRight",
  "browInnerUp",
  "browDownLeft",
  "browDownRight",
  "browOuterUpLeft",
  "browOuterUpRight",
  "mouthSmileLeft",
  "mouthSmileRight",
  "jawOpen",
  "mouthFunnel",
  "cheekSquintLeft",
  "cheekSquintRight",
  "eyeLookUpLeft",
  "eyeLookUpRight",
  "eyeLookDownLeft",
  "eyeLookDownRight",
  "eyeLookInLeft",
  "eyeLookInRight",
  "eyeLookOutLeft",
  "eyeLookOutRight",
];

export const REQUIRED_MORPHS = ["eyeBlinkLeft", "eyeBlinkRight", "mouthSmileLeft", "mouthSmileRight", "jawOpen", "browInnerUp"];
