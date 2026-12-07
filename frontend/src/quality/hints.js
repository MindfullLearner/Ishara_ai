// Friendly one-line live hints for the overlay and the status text.

const SIDE_LABEL = { left: "left", right: "right" };

export function liveHint(status) {
  if (!status || status.level === "idle") return "Starting hand tracking…";
  const { issue, cutOffSides = [], handsInFrame = 0 } = status;
  if (!issue) return status.ready ? "Great framing — you can record." : "Hold still for a moment…";
  switch (issue) {
    case "NO_PERSON":
      return "Sit facing the camera so we can see you.";
    case "MULTIPLE_PEOPLE":
      return "Only the signer should be in the frame.";
    case "UPPER_BODY_CUT_OFF":
      return "Move back a little so your head, shoulders and elbows are visible.";
    case "HANDS_CUT_OFF": {
      const sides = cutOffSides.filter((s) => SIDE_LABEL[s]);
      if (sides.length === 1) return `Move back a little, your ${SIDE_LABEL[sides[0]]} hand is cut off.`;
      return "Move back a little, your hands are cut off.";
    }
    case "HANDS_NOT_VISIBLE":
      return handsInFrame === 1 ? "Show both hands to the camera." : "Show your hands to the camera.";
    case "TOO_DARK":
      return "It’s too dark — face a window or lamp.";
    case "TOO_BRIGHT":
      return "Too bright — avoid light shining into the camera.";
    case "TOO_BLURRY":
      return "Hold the camera steady.";
    default:
      return "Adjust your position.";
  }
}

export function trackingLabel(handsInFrame, available) {
  if (!available) return "Tracking off";
  if (handsInFrame >= 2) return "Tracking: 2 hands";
  if (handsInFrame === 1) return "Tracking: 1 hand";
  return "Tracking: no hands";
}
