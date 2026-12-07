# ISHARA.AI greeting avatar — 3D asset specification

What a 3D artist (or tool) must deliver so the avatar drops into the website
without code changes. Send this whole file to the artist.

## 1. Character brief

- An **original** stylized, semi-realistic young Pakistani woman. It must not be
  a copy of any existing character or a real person's likeness.
- Look: polished animated-film style. Realistic proportions and skin/hair
  shading with a light cartoon touch: slightly larger expressive eyes, soft
  rounded features, a warm friendly smile. Cute and cool, not uncanny.
- Hair: long, voluminous, **curly** (defined ringlets), dark brown with warm
  highlights. It must not hide the hands, face or mouth.
- Skin: warm medium tone.
- Outfit in the brand colours: teal / ocean-blue top (#0B84B4 → #2FC7A3), ivory
  accents (#F4EEE2), an optional small yellow pin (#FFD84D). Long or 3/4 sleeves
  that keep the **wrists and hands fully visible**. No clothing that covers the
  hands.
- Framing on the site: head, shoulders and both hands, with room to sign.
  A neutral pose should read well at a slight 3/4 angle.

## 2. File

| Item | Requirement |
|---|---|
| Format | glTF 2.0 binary: `avatar.glb` |
| Placement | `frontend/public/avatar/avatar.glb` |
| Compression | Draco **or** Meshopt allowed (decoders are bundled) |
| Size | under **5 MB** compressed |
| Textures | up to **2048 × 2048**, PNG/JPEG/WebP or KTX2 (basis); PBR metallic-roughness |
| Polycount | about 30–60k triangles total (hair included) |
| Units / axes | metres, Y up, character faces **+Z** |
| Rest pose | T-pose or A-pose, fingers straight, mouth closed, eyes open looking forward |
| Materials | at most ~6 materials; hair may use alpha-to-coverage or alpha-clip cards |
| Animations | none needed (motion comes from the website's motion files) |

## 3. Skeleton (humanoid, all required unless marked optional)

One skinned mesh hierarchy with these bones. Any common naming works
(Mixamo `mixamorig:LeftArm`, VRM `J_Bip_L_UpperArm` / `leftUpperArm`,
Unreal `upperarm_l`, Rigify `DEF-upper_arm.L`). The site maps names
automatically and prints anything missing in the browser console.

- hips, spine, chest (optional), neck (optional), head
- leftEye, rightEye (optional but recommended; otherwise eye-look blendshapes are used)
- left/right: shoulder (optional), upper arm, lower arm (forearm), hand
- **every finger with 3 joints**, both hands: thumb 1-2-3, index 1-2-3,
  middle 1-2-3, ring 1-2-3, little/pinky 1-2-3
- **finger end bones** (e.g. `LeftHandIndex4`) strongly recommended: they give
  the true direction of the last finger joint
- Bone roll / axes can be anything: the player aims bones by direction.
- Skin weights: clean deformation at shoulders, elbows, wrists and every finger
  joint (test a fist, an open hand, and palm-up / palm-down wrist twists).

## 4. Face blendshapes (morph targets, ARKit names)

Required: `eyeBlinkLeft`, `eyeBlinkRight`, `browInnerUp`, `mouthSmileLeft`,
`mouthSmileRight`, `jawOpen`.

Recommended: `browDownLeft`, `browDownRight`, `browOuterUpLeft`,
`browOuterUpRight`, `cheekSquintLeft`, `cheekSquintRight`, `mouthFunnel`,
`eyeLookUpLeft/Right`, `eyeLookDownLeft/Right`, `eyeLookInLeft/Right`,
`eyeLookOutLeft/Right`. The full 52 ARKit set is welcome (mouth shapes help
PSL non-manual features later).

Prefixes are fine (`blendShape1.eyeBlinkLeft`). Blendshapes may live on the
head mesh and also on teeth/eyelash meshes with the same names.

## 5. Acceptance checklist

1. Put the file at `frontend/public/avatar/avatar.glb`.
2. In `frontend/src/avatar/config.js` set `AVATAR_SOURCE = "glb"`.
3. Open the landing page. In the browser console there must be **no**
   "missing required bones" message; any notes are listed as
   `[PslAvatar] avatar.glb notes`.
4. The idle pose shows relaxed hands in front of the waist, blinking works, the
   head and eyes follow the mouse, and the wave/greeting does not twist the
   wrists or bend fingers backwards.
5. File size under 5 MB; the landing page still loads quickly on a phone.

If anything fails, the site automatically falls back to the built-in avatar
and logs the reason.
