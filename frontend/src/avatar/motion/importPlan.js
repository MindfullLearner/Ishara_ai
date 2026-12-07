// Importer planning + motion-file building (pure, unit-tested). The dev page
// (src/avatar/dev/AvatarImporter.jsx) uses these.

export const MOTION_FORMAT_VERSION = 1;

/**
 * input:
 *  { mode: "single", videoDuration, ranges: [{ lineId, start, end }, ...] }   one video, marked times
 *  { mode: "separate", videos: [{ lineId, duration, start?, end? }, ...] }    one video per line
 * returns { segments: [{ lineId, videoIndex, start, end }], errors: [] }
 */
export function planSegments(input) {
  const errors = [];
  const segments = [];
  if (input?.mode === "single") {
    const dur = Number(input.videoDuration);
    if (!(dur > 0)) errors.push("Video duration is unknown.");
    const ranges = [...(input.ranges || [])].sort((a, b) => a.start - b.start);
    ranges.forEach((r, i) => {
      if (!(r.end > r.start)) errors.push(`${r.lineId}: end must be after start.`);
      else if (r.start < 0 || (dur > 0 && r.end > dur + 1e-6)) errors.push(`${r.lineId}: range is outside the video.`);
      else if (i > 0 && r.start < ranges[i - 1].end) errors.push(`${r.lineId}: overlaps ${ranges[i - 1].lineId}.`);
      else if (r.end - r.start < 0.5) errors.push(`${r.lineId}: range is shorter than 0.5 s.`);
      segments.push({ lineId: r.lineId, videoIndex: 0, start: r.start, end: r.end });
    });
    if (!ranges.length) errors.push("Mark at least one line.");
  } else if (input?.mode === "separate") {
    (input.videos || []).forEach((v, i) => {
      const start = v.start ?? 0;
      const end = v.end ?? v.duration;
      if (!(v.duration > 0)) errors.push(`${v.lineId}: video duration is unknown.`);
      else if (!(end > start)) errors.push(`${v.lineId}: end must be after start.`);
      segments.push({ lineId: v.lineId, videoIndex: i, start, end });
    });
    if (!input.videos?.length) errors.push("Add a video for at least one line.");
  } else {
    errors.push("Unknown import mode.");
  }
  return { segments: errors.length ? [] : segments, errors };
}

/** Sample times for a segment at a given fps (relative t starts at 0). */
export function sampleTimes(segment, fps = 30) {
  const out = [];
  const step = 1 / fps;
  for (let t = segment.start; t <= segment.end + 1e-9; t += step) out.push({ videoTime: t, t: Math.round((t - segment.start) * 1000) / 1000 });
  return out;
}

/** Fill short gaps (a hand briefly lost) by holding the last value. */
export function fillGaps(frames, maxGapFrames = 6) {
  const out = [];
  let lastHands = {};
  let lastDirs = {};
  let gap = { left: 0, right: 0 };
  for (const f of frames) {
    const next = { ...f, dirs: { ...f.dirs }, hands: { ...f.hands } };
    for (const side of ["left", "right"]) {
      if (next.hands[side]) {
        gap[side] = 0;
        lastHands[side] = next.hands[side];
        for (const [k, v] of Object.entries(next.dirs)) if (k.startsWith(side)) lastDirs[k] = v;
      } else if (lastHands[side] && gap[side] < maxGapFrames) {
        gap[side] += 1;
        next.hands[side] = lastHands[side];
        for (const [k, v] of Object.entries(lastDirs)) if (k.startsWith(side) && !next.dirs[k]) next.dirs[k] = v;
      }
    }
    out.push(next);
  }
  return out;
}

const round = (v) => Math.round(v * 1e4) / 1e4;

function compactFrame(f) {
  const dirs = {};
  for (const [k, v] of Object.entries(f.dirs || {})) dirs[k] = v.map(round);
  const hands = {};
  for (const [s, h] of Object.entries(f.hands || {})) hands[s] = { fwd: h.fwd.map(round), side: h.side.map(round) };
  const face = {};
  for (const [k, v] of Object.entries(f.face || {})) if (v > 0.02) face[k] = round(v);
  return { t: f.t, dirs, hands, head: f.head ? { yaw: round(f.head.yaw), pitch: round(f.head.pitch), roll: round(f.head.roll) } : null, face };
}

/**
 * Build the JSON written to public/avatar/motion/<line>-psl.json.
 * verifiedBy is ALWAYS empty here: a human fills it after the signer approves.
 */
export function buildMotionFile({ lineId, frames, fps, signer, recordedOn, consent, source, words = [], mirrored = false }) {
  if (!consent) throw new Error("Signer consent must be recorded before exporting.");
  const duration = frames.length ? frames[frames.length - 1].t : 0;
  return {
    format: "ishara-avatar-motion",
    version: MOTION_FORMAT_VERSION,
    id: lineId,
    fps,
    duration,
    space: "body: x = signer's left, y = up, z = toward camera",
    meta: {
      signer: signer || "",
      recordedOn: recordedOn || "",
      consent: true,
      source: source || "",
      mirroredInput: mirrored,
      createdAt: new Date().toISOString(),
      verifiedBy: "",
      verifiedOn: "",
      notes: "Captions show the meaning of the line, not a word-for-word transcription of the signs.",
    },
    words,
    frames: frames.map(compactFrame),
  };
}

/** Basic validation used by the player before trusting a motion file. */
export function validateMotionFile(json) {
  const problems = [];
  if (!json || json.format !== "ishara-avatar-motion") problems.push("Not an ISHARA motion file.");
  if (!Array.isArray(json?.frames) || json.frames.length < 2) problems.push("No frames.");
  if (json?.frames?.some((f, i, a) => i > 0 && f.t < a[i - 1].t)) problems.push("Frame times go backwards.");
  return problems;
}
