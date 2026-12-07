// Convert MediaPipe Tasks results into the shared frame-observation shape.

/**
 * MediaPipe's docs say handedness assumes a mirrored (selfie) image, but with
 * the Tasks models on our un-mirrored frames the label already matches the
 * signer's real hand. Verified against the Pose Landmarker's anatomical
 * wrists (left_wrist = 15) on test images: the "Left" hand sits on the pose's
 * left wrist. We pass it through, lower-cased.
 */
export function sideFromLabel(label) {
  if (label === "Left") return "left";
  if (label === "Right") return "right";
  return null;
}

export function toObservation(handResult, poseResult, { t = 0, brightness = null, sharpness = null } = {}) {
  const handedness = handResult?.handedness || handResult?.handednesses || [];
  const hands = (handResult?.landmarks || []).map((points, i) => {
    const category = handedness[i]?.[0];
    return {
      score: category?.score ?? 0,
      side: sideFromLabel(category?.categoryName),
      points: points.map((p) => ({ x: p.x, y: p.y })),
    };
  });
  const poses = (poseResult?.landmarks || []).map((person) =>
    person.map((p) => ({ x: p.x, y: p.y, visibility: p.visibility ?? 1 }))
  );
  return { t, poses, hands, brightness, sharpness };
}
