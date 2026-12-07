// DEV ONLY page: /dev/avatar-import (not included in production builds).
// Turns a real PSL signer's video into motion JSON for the greeting avatar.

import { useEffect, useMemo, useRef, useState } from "react";
import PslAvatar from "../PslAvatar";
import { buildMotionFile, fillGaps, planSegments, sampleTimes } from "../motion/importPlan";
import { calibrateHead, retargetFrame } from "../motion/retarget";
import { smoothFrames } from "../motion/oneEuro";
import { createImporterLandmarkers } from "./landmarkers";

const LINES = [
  { id: "line1", label: "Line 1 — Hello, how are you?" },
  { id: "line2", label: "Line 2 — Welcome to the platform" },
];

function seek(video, t) {
  return new Promise((resolve) => {
    const done = () => {
      video.removeEventListener("seeked", done);
      resolve();
    };
    video.addEventListener("seeked", done);
    video.currentTime = t;
    setTimeout(done, 3000);
  });
}

function download(name, json) {
  const blob = new Blob([JSON.stringify(json)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export default function AvatarImporter() {
  const [mode, setMode] = useState("single");
  const [files, setFiles] = useState([null, null]);
  const [durations, setDurations] = useState([0, 0]);
  const [ranges, setRanges] = useState({ line1: [0, 0], line2: [0, 0] });
  const [signer, setSigner] = useState("");
  const [recordedOn, setRecordedOn] = useState(new Date().toISOString().slice(0, 10));
  const [consent, setConsent] = useState(false);
  const [mirrored, setMirrored] = useState(false);
  const [fps, setFps] = useState(30);
  const [log, setLog] = useState([]);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState({});
  const videoRefs = [useRef(null), useRef(null)];
  const urls = useMemo(() => files.map((f) => (f ? URL.createObjectURL(f) : "")), [files]);
  useEffect(() => () => urls.forEach((u) => u && URL.revokeObjectURL(u)), [urls]);

  const say = (m) => setLog((l) => [...l, m]);

  async function run() {
    setLog([]);
    const plan =
      mode === "single"
        ? planSegments({ mode, videoDuration: durations[0], ranges: LINES.map((l) => ({ lineId: l.id, start: ranges[l.id][0], end: ranges[l.id][1] })).filter((r) => r.end > 0) })
        : planSegments({ mode, videos: LINES.map((l, i) => ({ lineId: l.id, duration: durations[i] })).filter((v, i) => files[i]) });
    if (plan.errors.length) return plan.errors.forEach(say);
    if (!consent) return say("Record the signer's consent first.");
    setBusy(true);
    try {
      const lm = await createImporterLandmarkers();
      say(`Models: ${lm.poseModel}, hand_landmarker${lm.hasFace ? ", face_landmarker" : " (no face model — face blendshapes skipped)"}`);
      const out = {};
      for (const seg of plan.segments) {
        const video = videoRefs[seg.videoIndex].current;
        const raw = [];
        const times = sampleTimes(seg, fps);
        for (let i = 0; i < times.length; i += 1) {
          await seek(video, times[i].videoTime);
          const frame = retargetFrame(lm.detect(video), { mirrored, t: times[i].t });
          if (frame) raw.push(frame);
          if (i % 15 === 0) say(`${seg.lineId}: ${i}/${times.length} frames`);
        }
        const frames = calibrateHead(smoothFrames(fillGaps(raw), { minCutoff: 1.4, beta: 0.04 }));
        out[seg.lineId] = buildMotionFile({ lineId: seg.lineId, frames, fps, signer, recordedOn, consent, mirrored, source: files[seg.videoIndex]?.name });
        say(`${seg.lineId}: ${frames.length} frames, ${out[seg.lineId].duration.toFixed(2)} s`);
      }
      lm.close();
      setResults(out);
    } catch (e) {
      say(`Error: ${e.message}`);
    } finally {
      setBusy(false);
    }
  }

  const preview = useMemo(() => {
    const ids = Object.keys(results);
    if (!ids.length) return null;
    return {
      pauseSeconds: 1,
      lines: ids.map((id) => ({
        id,
        short: id === "line1" ? "Hello" : "Welcome",
        captions: { ur: "", roman: "", en: LINES.find((l) => l.id === id)?.label || id },
        motion: results[id],
        clip: results[id],
        showPreviewChip: true,
        words: [],
      })),
    };
  }, [results]);

  return (
    <main style={{ maxWidth: 980, margin: "0 auto", padding: 24, fontFamily: "system-ui", color: "#193445" }}>
      <h1>PSL greeting importer (development only)</h1>
      <p>
        Import a real PSL signer's recording. The signer signs the <b>meaning</b> of each line in natural PSL. Exported files go to{" "}
        <code>frontend/public/avatar/motion/</code>. <code>verifiedBy</code> stays empty until the signer approves the avatar playback.
      </p>
      <fieldset>
        <legend>Input</legend>
        <label><input type="radio" checked={mode === "single"} onChange={() => setMode("single")} /> One video with both lines</label>{" "}
        <label><input type="radio" checked={mode === "separate"} onChange={() => setMode("separate")} /> One video per line</label>
        {(mode === "single" ? [0] : [0, 1]).map((i) => (
          <div key={i} style={{ marginTop: 12 }}>
            <label>
              {mode === "single" ? "Video" : LINES[i].label}:{" "}
              <input
                type="file"
                accept="video/*"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  setFiles((f) => Object.assign([...f], { [i]: file }));
                }}
              />
            </label>
            {urls[i] && (
              <video
                ref={videoRefs[i]}
                src={urls[i]}
                controls
                muted
                playsInline
                style={{ display: "block", width: 420, marginTop: 8 }}
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget;
                  // Browser-recorded WebM often reports Infinity until the end is reached.
                  if (!Number.isFinite(v.duration)) v.currentTime = 1e7;
                  else setDurations((d) => Object.assign([...d], { [i]: v.duration }));
                }}
                onDurationChange={(e) => {
                  const v = e.currentTarget;
                  if (Number.isFinite(v.duration) && v.duration > 0) {
                    const duration = v.duration;
                    setDurations((d) => Object.assign([...d], { [i]: duration }));
                  }
                }}
              />
            )}
          </div>
        ))}
        {mode === "single" && urls[0] &&
          LINES.map((l) => (
            <div key={l.id} style={{ marginTop: 8 }}>
              {l.label}: start{" "}
              <input type="number" step="0.01" value={ranges[l.id][0]} onChange={(e) => {
                const v = Number(e.target.value);
                setRanges((r) => ({ ...r, [l.id]: [v, r[l.id][1]] }));
              }} />{" "}
              <button type="button" onClick={() => { const t = videoRefs[0].current.currentTime; setRanges((r) => ({ ...r, [l.id]: [t, r[l.id][1]] })); }}>Use current time</button>{" "}
              end{" "}
              <input type="number" step="0.01" value={ranges[l.id][1]} onChange={(e) => {
                const v = Number(e.target.value);
                setRanges((r) => ({ ...r, [l.id]: [r[l.id][0], v] }));
              }} />{" "}
              <button type="button" onClick={() => { const t = videoRefs[0].current.currentTime; setRanges((r) => ({ ...r, [l.id]: [r[l.id][0], t] })); }}>Use current time</button>
            </div>
          ))}
      </fieldset>
      <fieldset style={{ marginTop: 12 }}>
        <legend>Signer and options</legend>
        <label>Signer name or ID <input value={signer} onChange={(e) => setSigner(e.target.value)} /></label>{" "}
        <label>Recorded on <input type="date" value={recordedOn} onChange={(e) => setRecordedOn(e.target.value)} /></label>
        <br />
        <label><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> The signer gave consent for this recording to animate the public avatar</label>
        <br />
        <label><input type="checkbox" checked={mirrored} onChange={(e) => setMirrored(e.target.checked)} /> The video is mirrored (selfie camera)</label>{" "}
        <label>Frames per second <select value={fps} onChange={(e) => setFps(Number(e.target.value))}><option>15</option><option>30</option></select></label>
      </fieldset>
      <p>
        <button type="button" onClick={run} disabled={busy}>{busy ? "Processing…" : "Process"}</button>{" "}
        {Object.entries(results).map(([id, json]) => (
          <button key={id} type="button" onClick={() => download(`${id}-psl.json`, json)}>Download {id}-psl.json</button>
        ))}
      </p>
      <pre style={{ background: "#f4f2ec", padding: 12, maxHeight: 220, overflow: "auto" }}>{log.join("\n")}</pre>
      {preview && (
        <section style={{ background: "linear-gradient(155deg,#0b84b4,#0a6f8d)", padding: 16, borderRadius: 20, maxWidth: 420 }}>
          <PslAvatar sequence={preview} autoPlay />
        </section>
      )}
    </main>
  );
}
