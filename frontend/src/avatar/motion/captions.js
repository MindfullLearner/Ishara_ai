// Caption helpers + the honesty rule for the "Preview animation" chip.

/** True unless the motion file was reviewed: meta.verifiedBy is a non-empty string. */
export function isUnverifiedMotion(motion) {
  const v = motion?.meta?.verifiedBy;
  return !(typeof v === "string" && v.trim().length > 0);
}

/** Index of the word being signed at time t, or -1 (needs word timings). */
export function activeWordIndex(words, t) {
  if (!Array.isArray(words) || !words.length) return -1;
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    if (t >= w.start && t < w.end) return i;
  }
  return -1;
}

/** Which line's captions to show: the playing/paused line, else line 0. */
export function captionLineIndex(seqState) {
  if (!seqState || seqState.index < 0) return 0;
  return seqState.index;
}
