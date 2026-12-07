// Loads MediaPipe Hand + Pose Landmarkers from LOCAL files (no CDN):
//   /mediapipe/wasm/*                        (copied from node_modules)
//   /mediapipe/models/hand_landmarker.task
//   /mediapipe/models/pose_landmarker_lite.task
// Tries the GPU delegate first and falls back to CPU.

const BASE = `${import.meta.env.BASE_URL || "/"}mediapipe/`;

let loading = null;
let lastTimestamp = 0;

/** MediaPipe VIDEO mode needs strictly increasing timestamps. */
export function nextTimestamp(now = performance.now()) {
  lastTimestamp = Math.max(lastTimestamp + 1, Math.round(now));
  return lastTimestamp;
}

export function isMobileDevice() {
  if (typeof navigator === "undefined") return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && window.innerWidth < 900);
}

async function create() {
  const vision = await import("@mediapipe/tasks-vision");
  const { FilesetResolver, HandLandmarker, PoseLandmarker } = vision;
  const fileset = await FilesetResolver.forVisionTasks(`${BASE}wasm`);

  const build = (delegate) =>
    Promise.all([
      HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: `${BASE}models/hand_landmarker.task`, delegate },
        runningMode: "VIDEO",
        numHands: 2,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      }),
      PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: `${BASE}models/pose_landmarker_lite.task`, delegate },
        runningMode: "VIDEO",
        numPoses: 2,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      }),
    ]);

  let hand;
  let pose;
  let delegate = "GPU";
  try {
    [hand, pose] = await build("GPU");
  } catch {
    delegate = "CPU";
    [hand, pose] = await build("CPU");
  }

  return {
    delegate,
    detect(source, timestamp = nextTimestamp()) {
      return {
        hands: hand.detectForVideo(source, timestamp),
        pose: pose.detectForVideo(source, timestamp),
      };
    },
  };
}

/** Shared, lazily created landmarkers. Rejects if wasm/models are missing. */
export function loadLandmarkers() {
  if (!loading) {
    loading = create().catch((error) => {
      loading = null;
      throw error;
    });
  }
  return loading;
}
