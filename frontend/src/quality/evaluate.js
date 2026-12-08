// Pure quality-gate logic. Line-by-line twin of backend/quality/evaluate.py;
// both read config/quality-criteria.json. Keep them in sync.
//
// Frame observation:
//   { t, poses: [[{x,y,visibility} x33], ...], hands: [{score, side, points:[{x,y} x21]}],
//     brightness: 0..255|null, sharpness: number|null }

export const HAND_ISSUES = new Set(["HANDS_NOT_VISIBLE", "HANDS_CUT_OFF"]);

export const REASON_PRIORITY = [
  "UNREADABLE",
  "TOO_SHORT",
  "TOO_LONG",
  "LOW_RESOLUTION",
  "NO_PERSON",
  "MULTIPLE_PEOPLE",
  "TOO_DARK",
  "TOO_BRIGHT",
  "TOO_BLURRY",
  "UPPER_BODY_CUT_OFF",
  "HANDS_CUT_OFF",
  "HANDS_NOT_VISIBLE",
];

const POSE_LEFT_WRIST = 15;
const POSE_RIGHT_WRIST = 16;

const priorityOf = (code) => {
  const i = REASON_PRIORITY.indexOf(code);
  return i === -1 ? 99 : i;
};

function inside(point, margin) {
  if (!point || point.x == null || point.y == null) return false;
  return point.x >= margin && point.x <= 1 - margin && point.y >= margin && point.y <= 1 - margin;
}

function visible(point, minVis) {
  return point.visibility == null || point.visibility >= minVis;
}

function poseCenter(pose) {
  const a = pose[11];
  const b = pose[12];
  if (a && b) return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  return pose[0] || { x: 0, y: 0 };
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));

function poseBox(pose) {
  const xs = pose.map((p) => clamp01(p.x));
  const ys = pose.map((p) => clamp01(p.y));
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

function isSamePerson(candidate, kept, f) {
  const a = poseCenter(candidate);
  const b = poseCenter(kept);
  if (Math.hypot(a.x - b.x, a.y - b.y) <= (f.duplicatePoseDistance ?? 0)) return true;
  const c = poseBox(candidate);
  const k = poseBox(kept);
  const cArea = Math.max(1e-6, (c.x1 - c.x0) * (c.y1 - c.y0));
  const ix = Math.max(0, Math.min(c.x1, k.x1) - Math.max(c.x0, k.x0));
  const iy = Math.max(0, Math.min(c.y1, k.y1) - Math.max(c.y0, k.y0));
  if ((ix * iy) / cArea >= (f.secondPersonMaxOverlap ?? 1.01)) return true;
  // A tiny "pose" (often fitted to the signer's own hands) is not a person.
  return c.y1 - c.y0 < (f.secondPersonMinScale ?? 0) * (k.y1 - k.y0);
}

/**
 * The pose model can report the same person twice, or fit a small ghost pose
 * to the signer's hands. Only clearly separate, person-sized poses count.
 */
export function distinctPoses(poses, f) {
  const kept = [];
  for (const pose of poses || []) {
    if (kept.every((k) => !isSamePerson(pose, k, f))) kept.push(pose);
  }
  return kept;
}

export function evaluateFrame(obs, criteria) {
  const f = criteria.frame;
  const margin = f.edgeMargin;
  const issues = [];
  const cutOffSides = [];

  const poses = distinctPoses(obs.poses, f);
  const people = poses.length;
  if (people === 0) issues.push("NO_PERSON");
  else if (people > 1) issues.push("MULTIPLE_PEOPLE");

  const pose = poses[0] || null;
  if (pose) {
    for (const idx of f.upperBodyLandmarks) {
      const point = pose[idx];
      if (!point || !visible(point, f.minLandmarkVisibility) || !inside(point, margin)) {
        issues.push("UPPER_BODY_CUT_OFF");
        break;
      }
    }
  }

  const hands = (obs.hands || []).filter((h) => (h.score || 0) >= f.minHandConfidence);
  let full = 0;
  for (const hand of hands) {
    const points = hand.points || [];
    if (points.length && points.every((p) => inside(p, margin))) full += 1;
    else cutOffSides.push(hand.side || "unknown");
  }

  if (pose && hands.length < f.requiredHands) {
    const seen = new Set(hands.map((h) => h.side));
    for (const [idx, side] of [[POSE_LEFT_WRIST, "left"], [POSE_RIGHT_WRIST, "right"]]) {
      const wrist = pose[idx];
      if (seen.has(side) || !wrist) continue;
      if (!inside(wrist, margin)) cutOffSides.push(side);
    }
  }

  if (full < f.requiredHands) {
    issues.push(cutOffSides.length ? "HANDS_CUT_OFF" : "HANDS_NOT_VISIBLE");
  }

  const { brightness, sharpness } = obs;
  if (brightness != null) {
    if (brightness < f.minBrightness) issues.push("TOO_DARK");
    else if (brightness > f.maxBrightness) issues.push("TOO_BRIGHT");
  }
  if (sharpness != null && sharpness < f.minSharpness) issues.push("TOO_BLURRY");

  return {
    passed: issues.length === 0,
    issues,
    handsInFrame: full,
    cutOffSides: [...new Set(cutOffSides)].sort(),
    people,
  };
}

function forgiveHandGaps(times, verdicts, tolerance) {
  const passed = verdicts.map((v) => v.passed);
  const n = verdicts.length;
  const step = times.length > 1 ? times[1] - times[0] : 0;
  let i = 0;
  while (i < n) {
    if (passed[i]) {
      i += 1;
      continue;
    }
    let j = i;
    while (j < n && !verdicts[j].passed) j += 1;
    const run = verdicts.slice(i, j);
    const handOnly = run.every((v) => v.issues.every((code) => HAND_ISSUES.has(code)));
    const bounded = i > 0 && j < n;
    if (handOnly && bounded && times[j] - times[i - 1] <= tolerance + 1e-9 + step) {
      for (let k = i; k < j; k += 1) passed[k] = true;
    }
    i = j;
  }
  return passed;
}

export function reason(code, criteria, ratio) {
  const info = criteria.reasons[code] || {};
  const item = { code, message: info.message || code, tip: info.tip || "" };
  if (ratio != null) item.ratio = Math.round(ratio * 1000) / 1000;
  return item;
}

const round3 = (x) => Math.round(x * 1000) / 1000;

export function evaluateClip(meta, observations, criteria) {
  const c = criteria.clip;
  const duration = meta.durationSeconds ?? null;
  const width = meta.width || 0;
  const height = meta.height || 0;
  const metaCodes = [];

  if (meta.readable === false || (!observations.length && !duration)) {
    metaCodes.push("UNREADABLE");
  } else {
    if (duration != null && duration < c.minDurationSeconds) metaCodes.push("TOO_SHORT");
    if (duration != null && duration > c.maxDurationSeconds) metaCodes.push("TOO_LONG");
    if (width && height && Math.min(width, height) < c.minShortSidePixels) metaCodes.push("LOW_RESOLUTION");
  }

  const verdicts = observations.map((o) => evaluateFrame(o, criteria));
  const times = observations.map((o) => Number(o.t || 0));
  const passedFlags = forgiveHandGaps(times, verdicts, c.handGapToleranceSeconds);
  const total = verdicts.length;
  const passRatio = total ? passedFlags.filter(Boolean).length / total : 0;

  const counts = {};
  verdicts.forEach((v, idx) => {
    if (passedFlags[idx]) return;
    for (const code of v.issues) counts[code] = (counts[code] || 0) + 1;
  });

  const ratioOf = (pred) => (total ? round3(verdicts.filter(pred).length / total) : 0);
  const stats = {
    handsRatio: ratioOf((v) => v.handsInFrame >= criteria.frame.requiredHands),
    upperBodyRatio: ratioOf((v) => v.people >= 1 && !v.issues.includes("UPPER_BODY_CUT_OFF")),
    singlePersonRatio: ratioOf((v) => v.people === 1),
    lightingOkRatio: ratioOf((v) => !v.issues.includes("TOO_DARK") && !v.issues.includes("TOO_BRIGHT")),
    sharpRatio: ratioOf((v) => !v.issues.includes("TOO_BLURRY")),
  };

  if (total === 0 && !metaCodes.includes("UNREADABLE")) metaCodes.push("UNREADABLE");

  const framesOk = total > 0 && passRatio >= c.minPassRatio;
  const passed = framesOk && metaCodes.length === 0;

  const reasons = [...metaCodes].sort((a, b) => priorityOf(a) - priorityOf(b)).map((code) => reason(code, criteria));
  if (!framesOk && total) {
    let frameCodes = Object.keys(counts).filter((code) => counts[code] / total >= c.reasonMinRatio);
    if (!frameCodes.length && Object.keys(counts).length) {
      frameCodes = [Object.keys(counts).reduce((a, b) => (counts[b] > counts[a] ? b : a))];
    }
    frameCodes.sort((a, b) => counts[b] - counts[a] || priorityOf(a) - priorityOf(b));
    if (frameCodes.includes("NO_PERSON")) {
      frameCodes = frameCodes.filter((x) => !HAND_ISSUES.has(x) && x !== "UPPER_BODY_CUT_OFF");
    }
    reasons.push(...frameCodes.slice(0, 3).map((code) => reason(code, criteria, counts[code] / total)));
  }

  return {
    passed,
    score: metaCodes.length ? 0 : Math.round(passRatio * 100),
    passRatio: round3(passRatio),
    framesChecked: total,
    durationSeconds: duration != null ? Math.round(duration * 100) / 100 : null,
    width: width || null,
    height: height || null,
    fps: meta.fps ?? null,
    reasons: passed ? [] : reasons,
    stats,
    criteriaVersion: criteria.version,
  };
}

/**
 * Live guidance over a rolling window of frame verdicts.
 * Returns { level: "good"|"warn"|"bad"|"idle", ready, ratio, issue, cutOffSides, handsInFrame }.
 */
export function evaluateWindow(entries, now, criteria) {
  const live = criteria.live;
  const recent = entries.filter((e) => now - e.time <= live.windowSeconds * 1000);
  if (!recent.length) return { level: "idle", ready: false, ratio: 0, issue: null, cutOffSides: [], handsInFrame: 0 };
  const ratio = recent.filter((e) => e.verdict.passed).length / recent.length;
  const latest = recent[recent.length - 1].verdict;
  const ready = ratio >= live.minWindowPassRatio;
  const counts = {};
  for (const e of recent) for (const code of e.verdict.issues) counts[code] = (counts[code] || 0) + 1;
  const issue = latest.issues.length
    ? [...latest.issues].sort((a, b) => (counts[b] || 0) - (counts[a] || 0) || priorityOf(a) - priorityOf(b))[0]
    : null;
  const severe = issue === "NO_PERSON" || issue === "MULTIPLE_PEOPLE" || issue === "HANDS_NOT_VISIBLE";
  const level = ready && !issue ? "good" : ready ? "warn" : severe ? "bad" : "warn";
  return {
    level,
    ready,
    ratio: round3(ratio),
    issue,
    issues: [...latest.issues],
    cutOffSides: latest.cutOffSides,
    handsInFrame: latest.handsInFrame,
  };
}
