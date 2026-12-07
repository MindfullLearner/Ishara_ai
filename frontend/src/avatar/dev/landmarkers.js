// DEV ONLY: MediaPipe landmarkers for the signer importer (local models).
// pose_landmarker_full.task is used when present (better 3D), else the lite model.
// face_landmarker.task is optional (face blendshapes).

const BASE = `${import.meta.env.BASE_URL || "/"}mediapipe/`;

async function exists(url) {
  try {
    const r = await fetch(url, { method: "HEAD" });
    const type = r.headers.get("content-type") || "";
    return r.ok && !type.includes("text/html");
  } catch {
    return false;
  }
}

export async function createImporterLandmarkers() {
  const vision = await import("@mediapipe/tasks-vision");
  const { FilesetResolver, PoseLandmarker, HandLandmarker, FaceLandmarker } = vision;
  const fileset = await FilesetResolver.forVisionTasks(`${BASE}wasm`);
  const poseModel = (await exists(`${BASE}models/pose_landmarker_full.task`)) ? "pose_landmarker_full.task" : "pose_landmarker_lite.task";
  const hasFace = await exists(`${BASE}models/face_landmarker.task`);
  const opts = (model) => ({ baseOptions: { modelAssetPath: `${BASE}models/${model}`, delegate: "GPU" }, runningMode: "VIDEO" });
  const [pose, hand, face] = await Promise.all([
    PoseLandmarker.createFromOptions(fileset, { ...opts(poseModel), numPoses: 1 }),
    HandLandmarker.createFromOptions(fileset, { ...opts("hand_landmarker.task"), numHands: 2 }),
    hasFace ? FaceLandmarker.createFromOptions(fileset, { ...opts("face_landmarker.task"), outputFaceBlendshapes: true, numFaces: 1 }) : null,
  ]);
  let ts = 0;
  return {
    poseModel,
    hasFace,
    detect(video) {
      ts += 34;
      const p = pose.detectForVideo(video, ts);
      const h = hand.detectForVideo(video, ts);
      const f = face ? face.detectForVideo(video, ts) : null;
      const handedness = h.handedness || h.handednesses || [];
      return {
        poseWorld: p.worldLandmarks?.[0] || null,
        poseImage: p.landmarks?.[0] || null,
        hands: (h.worldLandmarks || []).map((world, i) => ({
          world,
          side: (handedness[i]?.[0]?.categoryName || "").toLowerCase() || null,
          wristImage: h.landmarks?.[i]?.[0] ? { x: h.landmarks[i][0].x, y: h.landmarks[i][0].y } : undefined,
        })),
        faceBlendshapes: f?.faceBlendshapes?.[0]?.categories || [],
      };
    },
    close() {
      pose.close();
      hand.close();
      face?.close();
    },
  };
}
