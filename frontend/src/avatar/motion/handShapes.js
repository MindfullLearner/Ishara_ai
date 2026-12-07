// Turn friendly finger "curl" angles into the direction format used by
// motion frames. Used for idle poses and the placeholder wave only — never
// for PSL signs (those come from a real signer's recording).

import { FINGERS } from "../rig/skeleton";
import { add, cross, deg, normalize, rotateAround, scale } from "../math";

/** Palm normal (out of the palm) from a hand basis; same formula as retarget. */
export function palmNormal(hand, side) {
  const n = normalize(cross(hand.side, hand.fwd));
  return side === "right" ? n : scale(n, -1);
}

/**
 * curls: { Thumb:[a,b,c], Index:[...], ... } degrees per joint (0 = straight).
 * spread: degrees the fingers fan out (index -> little).
 */
export function fingerDirsFromCurls(side, hand, curls = {}, spread = 6) {
  const out = {};
  const normal = palmNormal(hand, side);
  const towardThumb = hand.side; // pinky -> index direction
  FINGERS.forEach((finger, fi) => {
    const angles = curls[finger] || [8, 10, 6];
    let dir;
    let axis;
    if (finger === "Thumb") {
      // Thumb starts angled out toward the index side and slightly in front of the palm.
      dir = normalize(add(add(scale(hand.fwd, 0.55), scale(towardThumb, 0.75)), scale(normal, 0.35)));
      axis = normalize(cross(dir, normal));
    } else {
      const fan = deg((1.5 - (fi - 1)) * spread * 0.5); // index fans toward thumb, little away
      dir = rotateAround(hand.fwd, normal, side === "right" ? fan : -fan);
      axis = normalize(cross(normal, dir)); // rotating dir about this axis bends it toward the palm
      axis = scale(axis, -1);
    }
    for (let j = 0; j < 3; j += 1) {
      dir = normalize(rotateAround(dir, axis, deg(angles[j] || 0)));
      if (finger !== "Thumb") {
        // keep bending inside the finger plane
      }
      out[`${side}${finger}${j + 1}`] = dir;
    }
  });
  return out;
}
