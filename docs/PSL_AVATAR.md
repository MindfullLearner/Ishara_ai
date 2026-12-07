# PSL greeting avatar

The hero glass box on the landing page shows an interactive 3D avatar that
greets visitors with two lines. Code: `frontend/src/avatar/`.

| Part | File |
|---|---|
| Model switch (procedural / GLB) | `src/avatar/config.js` → `AVATAR_SOURCE` |
| Greeting lines, captions, motion paths, pause | `public/avatar/greeting.sequence.json` |
| Signer motion files | `public/avatar/motion/line1-psl.json`, `line2-psl.json` |
| Asset spec for the 3D artist | `docs/AVATAR_SPEC.md` |
| Dev-only importer page | http://localhost:3000/dev/avatar-import (only in `npm run dev`) |

## Honesty rules

- The avatar never shows hand-authored "PSL" signs. Until a real signer's
  recording is imported, each line plays a **placeholder**: a simple friendly
  wave and a nod. The chip **"Preview animation"** is shown.
- The chip disappears for a line only when that line's motion file has a
  non-empty `meta.verifiedBy`.
- Captions show the **meaning** of each line. PSL has its own grammar, so the
  signs are not a word-for-word transcription of the Urdu text.

## How to record and import the signer's greeting

### The two lines (meaning to sign)

1. **Hello, how are you?** — Roman Urdu: *Assalam-o-Alaikum, aap kaise hain* —
   Urdu: السلام علیکم، آپ کیسے ہیں
2. **Welcome — you are welcome on this platform.** — Roman Urdu: *Khush amdeed,
   is platform par aapko welcome kiya jata hai* — Urdu: خوش آمدید، اس پلیٹ فارم
   پر آپ کو خوش آمدید کہا جاتا ہے

### Brief for the signer

> Please sign the **meaning** of these two lines in natural Pakistan Sign
> Language, the way you would greet a visitor — not word for word. One or two
> takes of each line is enough. Use a plain background and good, even light.
> Keep both hands and your upper body (head to waist) in the frame the whole
> time. Face the camera. Short pause between the two lines. Your recording will
> animate a public avatar on the ISHARA.AI website; we only use it with your
> consent and you will review the result before it goes public.

Camera: 1080p if possible, 30 fps or more, camera at chest height, about 1.5–2 m
away, no back-light. A phone in landscape on a tripod works well. A selfie
(mirrored) video is fine — tick "mirrored" in the importer.

### One-time setup (models for the importer)

```powershell
cd C:\Users\cw\FYP-isharaAI\ishara-ai\frontend
Invoke-WebRequest https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task -OutFile public\mediapipe\models\face_landmarker.task
Invoke-WebRequest https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task -OutFile public\mediapipe\models\pose_landmarker_full.task
```

(Both are optional: without them the importer uses the lite pose model and skips
face expressions.)

### Import

1. `npm run dev`, open http://localhost:3000/dev/avatar-import.
2. Choose **one video with both lines** (mark start/end of each line with "Use
   current time") or **one video per line**.
3. Enter the signer's name or ID and the recording date, tick **consent**, tick
   **mirrored** if it is a selfie video. Click **Process**.
4. Watch the preview avatar. Click **Download line1-psl.json** / **line2-psl.json**
   and save them in `frontend/public/avatar/motion/`.
5. Reload the landing page: the lines now play the signer's motion. The
   "Preview animation" chip stays until review is done.

### Review with the signer (before public use)

The signer (and ideally a second fluent PSL user) watches the avatar on the
landing page, at normal speed and at 0.5x:

- [ ] Each line is understandable as natural PSL for its intended meaning.
- [ ] Handshapes are correct (finger positions, thumb), no fingers bent
      unnaturally.
- [ ] Palm orientation, location and movement path match the signer's video.
- [ ] Left/right are correct (the signer's dominant hand drives the avatar's
      same hand).
- [ ] Facial expression and head movement support the meaning.
- [ ] Timing feels natural; nothing is cut off at the start or end.
- [ ] The signer agrees the avatar may represent their signing publicly.

### Mark as verified

When the checklist passes, open each motion file and fill in, for example:

```json
"meta": {
  "verifiedBy": "Signer S-01 and reviewer A. Khan",
  "verifiedOn": "2026-12-15",
  ...
}
```

and set `"placeholderMotion": false` for that line in
`public/avatar/greeting.sequence.json` (documentation flag). The chip disappears
automatically for verified lines. If the motion is re-imported, `verifiedBy` is
empty again and must be reviewed again.

## Swap in a real 3D model

See `AVATAR_SPEC.md`. Short version: put `avatar.glb` in
`frontend/public/avatar/`, set `AVATAR_SOURCE = "glb"` in
`frontend/src/avatar/config.js`, reload. If anything is wrong the built-in
avatar is used and the console says why.

## Poster (fallback image)

If WebGL is unavailable the box shows a poster with the captions. To make the
poster from the real scene: run `npm run dev`, open the landing page, then in
the browser console run `__pslAvatarPoster()` and save the downloaded
`poster.webp` into `frontend/public/avatar/`. Without it a simple illustration
is shown.

## Reusing the component

```jsx
import PslAvatar from "../avatar/PslAvatar";
<PslAvatar compact captions sequenceUrl="/avatar/greeting.sequence.json" />
```

Props: `sequenceUrl` or `sequence`, `captions`, `compact`, `autoPlay`, `label`.
