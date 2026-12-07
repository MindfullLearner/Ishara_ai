# Landing hero character (asset-driven)

The glass box on the right of the landing hero shows an original character
from images you supply. Code: `frontend/src/components/landing/heroAvatar/`.
No text or buttons are shown in the box. If `center.*` is missing, a
built-in vector character (`HeroCharacter.jsx`: original girl, straight long
hair, teal top, waves on first view and on click) is shown, and the dev
console says so. Your images replace her automatically.

## Files (put them in `frontend/public/avatar/hero/`)

All files must share **the same canvas size and framing**: the character
cropped at the waist, centred, facing the camera, transparent background
(except the green-screen MP4).

| File | Required | Format | Size |
|---|---|---|---|
| `center.webp` (or `.avif` / `.png`) | yes | still, smiling, looking straight at the camera | 900 × 1100 px, ≤ 250 KB |
| `blink.webp` (or `.avif` / `.png`) | optional | identical to center but eyes closed | 900 × 1100 px, ≤ 250 KB |
| wave — pick ONE: | | | |
| `wave.webm` | | VP9 with alpha (transparent), 24–30 fps, 2–3 s | 900 × 1100, ≤ 1.5 MB |
| `wave.mp4` | | H.264 on pure green #00FF00, 24–30 fps, 2–3 s | 900 × 1100, ≤ 1.5 MB |
| `wave/frame_0001.webp` … | | transparent WebP frames, 24 fps | 900 × 1100 each, ≤ 40 KB each |

Wave should start and end on the `center` pose so it blends back to idle.

**Simplest to produce:** `wave.mp4` on a green background (any video/AI tool can
export it; the site removes the green). Best quality and Safari support:
WebP frames. Transparent `wave.webm` doesn't play in Safari — there the site
uses frames or the green MP4 if present, otherwise she just stays in the still
pose.

Optional `manifest.json` (same folder) to override names or keying, e.g.
`{"center":"girl_front.webp","fps":24,"key":{"color":"#00ff00","similarity":0.3,"smoothness":0.1,"spill":0.7}}`.

## Converting / compressing (PowerShell, ffmpeg)

```powershell
cd C:\Users\cw\FYP-isharaAI\ishara-ai\frontend\public\avatar\hero
# PNG -> WebP (~quality 82)
ffmpeg -i center.png -vf scale=900:1100 -c:v libwebp -quality 82 center.webp
ffmpeg -i blink.png  -vf scale=900:1100 -c:v libwebp -quality 82 blink.webp
# Transparent MOV/PNG sequence -> transparent WebM (VP9 alpha)
ffmpeg -i wave.mov -vf scale=900:1100,fps=24 -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 1M -an wave.webm
# Green-screen video -> small MP4
ffmpeg -i wave_green.mov -vf scale=900:1100,fps=24 -c:v libx264 -crf 24 -pix_fmt yuv420p -an wave.mp4
# Transparent video -> WebP frames
mkdir wave; ffmpeg -i wave.mov -vf scale=900:1100,fps=24 -c:v libwebp -quality 78 wave\frame_%04d.webp
```

(Install ffmpeg once with `winget install Gyan.FFmpeg` if needed.)
