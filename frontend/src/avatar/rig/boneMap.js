// Map arbitrary rig bone names (Mixamo, VRM, Unreal, Blender/Rigify-ish,
// Ready-Player-Me ...) onto the canonical skeleton, and blendshape names onto
// ARKit names. Pure functions: easy to test, used by the GLB loader.

import { CANONICAL_BONES, FACE_MORPHS, FINGERS, OPTIONAL_BONES, REQUIRED_MORPHS } from "./skeleton";

/** Lower-case, drop namespaces/prefixes and separators. */
export function normalizeName(name) {
  let n = String(name || "");
  n = n.replace(/^.*[:|]/, ""); // "mixamorig:Hips", "Armature|Hips"
  n = n.replace(/^(mixamorig\d*|def[-_]|org[-_]|bip0?1[ _]?|cc_base_|rig[-_]|j_bip_[clr]_|j_)/i, "");
  return n.toLowerCase().replace(/[\s._-]/g, "");
}

/** Split a raw bone name into { side, rest } (side = "left" | "right" | null). */
export function splitSide(raw) {
  let s = String(raw || "").replace(/^.*[:|]/, "");
  let side = null;
  let m = s.match(/^(?:J_Bip_|J_Adj_)?([LRC])_/i);
  if (m) {
    side = { l: "left", r: "right" }[m[1].toLowerCase()] || null;
    s = s.slice(m[0].length);
  }
  if (!side && (m = s.match(/[_.\- ]([LR])$/i))) {
    side = m[1].toLowerCase() === "l" ? "left" : "right";
    s = s.slice(0, -m[0].length);
  }
  if (!side && (m = s.match(/left|right/i))) {
    side = m[0].toLowerCase();
    s = s.replace(m[0], "");
  }
  return { side, rest: s };
}

const CORE_ALIASES = {
  hips: ["hips", "pelvis", "hip", "root_hips"],
  spine: ["spine", "spine1", "spine01", "lowerback", "abdomen"],
  chest: ["chest", "spine2", "spine02", "spine03", "upperchest", "spine3", "thorax"],
  neck: ["neck", "neck1", "neck01"],
  head: ["head"],
};

const LIMB_ALIASES = {
  Shoulder: ["shoulder", "clavicle", "collar"],
  UpperArm: ["upperarm", "arm", "uparm", "humerus"],
  LowerArm: ["lowerarm", "forearm", "elbow", "lowarm"],
  Hand: ["hand", "wrist"],
  Eye: ["eye", "faceeye"],
};

const FINGER_ALIASES = {
  Thumb: ["thumb"],
  Index: ["index", "indexfinger", "pointer"],
  Middle: ["middle", "middlefinger"],
  Ring: ["ring", "ringfinger"],
  Little: ["little", "pinky", "littlefinger", "pinkie"],
};

function core(n) {
  for (const [canon, list] of Object.entries(CORE_ALIASES)) if (list.includes(n)) return canon;
  return null;
}

/**
 * Canonical name for one bone, or null.
 * Examples: "mixamorig:LeftHandIndex2" -> "leftIndex2", "J_Bip_R_UpperArm" -> "rightUpperArm",
 * "thumb_02_l" -> "leftThumb2", "LeftEye" -> "leftEye".
 */
export function canonicalBoneName(raw, { thumbHasMetacarpal = true } = {}) {
  const { side, rest } = splitSide(raw);
  const n = normalizeName(rest);
  if (!side) return core(n);
  const S = side;
  // Fingers: optional "hand" prefix; digits 0-4 (Mixamo 1-3, +4 end; UE 01-03)
  // or VRM words. VRM 1.0 thumb = Metacarpal/Proximal/Distal, others Proximal/Intermediate/Distal.
  const words = { metacarpal: 1, proximal: 1, intermediate: 2, distal: 3 };
  for (const [canon, list] of Object.entries(FINGER_ALIASES)) {
    for (const alias of list) {
      const m = n.match(new RegExp(`^(?:hand)?${alias}(metacarpal|proximal|intermediate|distal|0?([0-4]))?$`));
      if (!m) continue;
      let idx;
      if (m[1] && words[m[1]]) {
        idx = words[m[1]];
        // VRM 1.0 thumbs: Metacarpal(1) / Proximal(2) / Distal(3).
        // VRM 0.x thumbs: Proximal(1) / Intermediate(2) / Distal(3).
        if (canon === "Thumb" && m[1] === "proximal" && thumbHasMetacarpal) idx = 2;
      } else {
        idx = m[2] !== undefined ? Number(m[2]) : 1;
      }
      if (idx === 0) idx = 1;
      if (idx === 4) return `${S}${canon}3Tip`;
      if (idx > 3) return null;
      return `${S}${canon}${idx}`;
    }
  }
  for (const [canon, list] of Object.entries(LIMB_ALIASES)) {
    if (list.includes(n)) return `${S}${canon}`;
  }
  return null;
}

/**
 * Build the canonical -> rig-name map for a list of bone names.
 * Returns { map, missingRequired, missingOptional, unmapped }.
 */
export function mapBones(names) {
  const map = {};
  const unmapped = [];
  const thumbHasMetacarpal = names.some((n) => /thumb.?metacarpal/i.test(String(n)));
  for (const raw of names) {
    const canon = canonicalBoneName(raw, { thumbHasMetacarpal });
    if (!canon) {
      unmapped.push(raw);
      continue;
    }
    if (!map[canon]) map[canon] = raw; // first wins (closest to root in traversal order)
  }
  const missing = CANONICAL_BONES.filter((b) => !map[b]);
  return {
    map,
    missingRequired: missing.filter((b) => !OPTIONAL_BONES.has(b)),
    missingOptional: missing.filter((b) => OPTIONAL_BONES.has(b)),
    unmapped,
  };
}

/** Map blendshape names (any prefix/case) to ARKit names. */
export function mapMorphs(names) {
  const lookup = new Map(FACE_MORPHS.map((m) => [m.toLowerCase(), m]));
  const extra = { mouthsmile: "mouthSmileLeft", blink: "eyeBlinkLeft", mouthopen: "jawOpen" };
  const map = {};
  for (const raw of names) {
    const key = String(raw).replace(/^.*[.:]/, "").replace(/[\s_-]/g, "").toLowerCase();
    const arkit = lookup.get(key) || extra[key];
    if (arkit && !map[arkit]) map[arkit] = raw;
  }
  // A single symmetric shape can drive both sides.
  for (const [l, r] of [["mouthSmileLeft", "mouthSmileRight"], ["eyeBlinkLeft", "eyeBlinkRight"]]) {
    if (map[l] && !map[r]) map[r] = map[l];
  }
  return {
    map,
    missingRequired: REQUIRED_MORPHS.filter((m) => !map[m]),
    missingOptional: FACE_MORPHS.filter((m) => !map[m] && !REQUIRED_MORPHS.includes(m)),
  };
}

/** One readable report line per problem, for the console and AVATAR_SPEC checks. */
export function describeRigReport(bones, morphs) {
  const lines = [];
  if (bones.missingRequired.length) lines.push(`Missing required bones: ${bones.missingRequired.join(", ")}`);
  if (bones.missingOptional.length) lines.push(`Missing optional bones: ${bones.missingOptional.join(", ")}`);
  if (morphs.missingRequired.length) lines.push(`Missing required blendshapes: ${morphs.missingRequired.join(", ")}`);
  return lines;
}

export { FINGERS };
