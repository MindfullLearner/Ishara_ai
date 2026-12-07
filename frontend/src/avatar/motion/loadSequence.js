// Load the greeting sequence + motion files. A missing/invalid motion file
// means that line plays the clearly-marked placeholder.

import { validateMotionFile } from "./importPlan";
import { makePlaceholderClip } from "./placeholder";
import { isUnverifiedMotion } from "./captions";

export async function loadSequence(url, fetchImpl = fetch) {
  const res = await fetchImpl(url);
  if (!res.ok) throw new Error(`Sequence not found: ${url}`);
  const seq = await res.json();
  const lines = await Promise.all(
    (seq.lines || []).map(async (line) => {
      let motion = null;
      if (line.motion) {
        try {
          const r = await fetchImpl(line.motion);
          const type = r.headers?.get?.("content-type") || "";
          if (r.ok && type.includes("json")) {
            const json = await r.json();
            if (validateMotionFile(json).length === 0) motion = json;
          }
        } catch {
          motion = null;
        }
      }
      const clip = motion || makePlaceholderClip({ duration: line.placeholderDurationSeconds || 3, variant: line.placeholderVariant || "wave" });
      return {
        ...line,
        motion,
        clip,
        isPlaceholder: !motion,
        showPreviewChip: isUnverifiedMotion(motion),
        words: motion?.words || [],
      };
    })
  );
  return { pauseSeconds: seq.pauseSeconds ?? 1, note: seq.note, lines };
}
