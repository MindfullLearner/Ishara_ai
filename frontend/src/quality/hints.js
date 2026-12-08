// Friendly one-line live hints for the overlay and the status text.

const SIDE_LABEL = { left: "left", right: "right" };

/**
 * Hand issues mean nothing before recording: people rest their hands until they
 * start signing. framingOnly ignores them so guidance is about position and light.
 */
export const HAND_HINT_CODES = new Set(["HANDS_NOT_VISIBLE", "HANDS_CUT_OFF"]);

export function framingStatus(status) {
  if (!status || status.level === "idle") return status;
  const others = (status.issues || (status.issue ? [status.issue] : [])).filter((code) => !HAND_HINT_CODES.has(code));
  if (!others.length) return { ...status, issue: null, level: "good", ready: true };
  if (!HAND_HINT_CODES.has(status.issue)) return status;
  const severe = others[0] === "NO_PERSON" || others[0] === "MULTIPLE_PEOPLE";
  return { ...status, issue: others[0], level: severe ? "bad" : "warn", ready: false };
}

export function liveHint(status, { framingOnly = false } = {}) {
  if (!status || status.level === "idle") return "Starting hand tracking…";
  const { issue, cutOffSides = [] } = status;
  if (!issue) {
    if (framingOnly) return "Framing looks good. Press record when you’re ready.";
    return status.ready ? "Looking good — keep signing." : "Hold still for a moment…";
  }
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
      return "Keep your signing hand inside the frame.";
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
