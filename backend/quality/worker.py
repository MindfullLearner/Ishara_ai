"""MediaPipe + OpenCV quality worker.

Runs in the SEPARATE Python 3.12 environment (backend/.venv-quality) because
MediaPipe has no wheels for the main backend's Python. The API process starts
it as a subprocess:

    <python> worker.py <video_path> <criteria_json_path> <models_dir>

It prints JSON lines on stdout:
    {"type": "progress", "value": 0.0..1.0}
    {"type": "result", "meta": {...}, "observations": [...]}
    {"type": "error", "code": "UNREADABLE" | "WORKER_ERROR", "detail": "..."}

The video is only read. Nothing is written or uploaded anywhere.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path


def emit(payload: dict) -> None:
    sys.stdout.write(json.dumps(payload, separators=(",", ":")) + "\n")
    sys.stdout.flush()


def gray_metrics(np, cv2, frame_bgr, analysis_width: int) -> tuple[float, float]:
    """Mean luminance (0-255) and 4-neighbour Laplacian variance.

    Same formula as frontend/src/quality/imageMetrics.js.
    """
    h, w = frame_bgr.shape[:2]
    if w > analysis_width:
        new_h = max(1, round(h * analysis_width / w))
        frame_bgr = cv2.resize(frame_bgr, (analysis_width, new_h), interpolation=cv2.INTER_AREA)
    rgb = frame_bgr[:, :, ::-1].astype(np.float64)
    gray = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
    brightness = float(gray.mean())
    if gray.shape[0] < 3 or gray.shape[1] < 3:
        return brightness, 0.0
    lap = (
        gray[:-2, 1:-1] + gray[2:, 1:-1] + gray[1:-1, :-2] + gray[1:-1, 2:]
        - 4.0 * gray[1:-1, 1:-1]
    )
    return brightness, float(lap.var())


def _r(v) -> float:
    return round(float(v), 4)


def main(argv: list[str]) -> int:
    if len(argv) != 4:
        emit({"type": "error", "code": "WORKER_ERROR", "detail": "usage: worker.py video criteria models"})
        return 2
    video_path, criteria_path, models_dir = argv[1], Path(argv[2]), Path(argv[3])

    try:
        import cv2
        import numpy as np
        import mediapipe as mp
        from mediapipe.tasks import python as mp_python
        from mediapipe.tasks.python import vision
    except Exception as error:  # pragma: no cover - environment problem
        emit({"type": "error", "code": "WORKER_ERROR", "detail": f"import failed: {type(error).__name__}"})
        return 3

    criteria = json.loads(criteria_path.read_text(encoding="utf-8"))
    fps_target = float(criteria["sampling"]["framesPerSecond"])
    max_frames = int(criteria["sampling"]["maxSampledFrames"])
    analysis_width = int(criteria["frame"]["analysisWidth"])
    max_duration = float(criteria["clip"]["maxDurationSeconds"])

    hand_model = models_dir / "hand_landmarker.task"
    pose_model = models_dir / "pose_landmarker_lite.task"
    if not hand_model.exists() or not pose_model.exists():
        emit({"type": "error", "code": "WORKER_ERROR", "detail": "model files missing"})
        return 4

    capture = cv2.VideoCapture(video_path)
    if not capture.isOpened():
        emit({"type": "error", "code": "UNREADABLE", "detail": "cannot open video"})
        return 0

    width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
    height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
    native_fps = float(capture.get(cv2.CAP_PROP_FPS) or 0)
    frame_count = float(capture.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    est_duration = frame_count / native_fps if native_fps > 0 and frame_count > 0 else None

    base = mp_python.BaseOptions
    hand = vision.HandLandmarker.create_from_options(
        vision.HandLandmarkerOptions(
            base_options=base(model_asset_path=str(hand_model)),
            running_mode=vision.RunningMode.VIDEO,
            num_hands=2,
            min_hand_detection_confidence=0.5,
            min_hand_presence_confidence=0.5,
            min_tracking_confidence=0.5,
        )
    )
    pose = vision.PoseLandmarker.create_from_options(
        vision.PoseLandmarkerOptions(
            base_options=base(model_asset_path=str(pose_model)),
            running_mode=vision.RunningMode.VIDEO,
            num_poses=2,
            min_pose_detection_confidence=0.5,
            min_pose_presence_confidence=0.5,
            min_tracking_confidence=0.5,
        )
    )

    observations: list[dict] = []
    step = 1.0 / fps_target
    next_t = 0.0
    last_t = 0.0
    index = 0
    last_progress = -1.0
    last_ts_ms = -1

    try:
        while True:
            ok = capture.grab()
            if not ok:
                break
            pos_ms = capture.get(cv2.CAP_PROP_POS_MSEC)
            t = (pos_ms / 1000.0) if pos_ms and pos_ms > 0 else (index / native_fps if native_fps > 0 else index / 30.0)
            index += 1
            last_t = max(last_t, t)
            if t > max_duration + 5:
                # Clearly too long: stop decoding; the duration check will fail it.
                break
            if t + 1e-6 < next_t or len(observations) >= max_frames:
                continue
            ok, frame = capture.retrieve()
            if not ok or frame is None:
                continue
            next_t += step
            if not width or not height:
                height, width = frame.shape[:2]

            brightness, sharpness = gray_metrics(np, cv2, frame, analysis_width)
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
            ts_ms = max(last_ts_ms + 1, int(t * 1000))
            last_ts_ms = ts_ms
            hand_result = hand.detect_for_video(image, ts_ms)
            pose_result = pose.detect_for_video(image, ts_ms)

            hands = []
            for i, landmarks in enumerate(hand_result.hand_landmarks or []):
                category = (hand_result.handedness[i] or [None])[0] if hand_result.handedness else None
                label = getattr(category, "category_name", None)
                # Same convention as the browser: on un-mirrored frames the
                # label matches the signer's real hand (checked against pose).
                side = {"Left": "left", "Right": "right"}.get(label)
                hands.append({
                    "score": _r(getattr(category, "score", 0.0) or 0.0),
                    "side": side,
                    "points": [{"x": _r(p.x), "y": _r(p.y)} for p in landmarks],
                })
            poses = [
                [{"x": _r(p.x), "y": _r(p.y), "visibility": _r(getattr(p, "visibility", 1.0) or 0.0)} for p in person]
                for person in (pose_result.pose_landmarks or [])
            ]
            observations.append({
                "t": round(t, 3),
                "poses": poses,
                "hands": hands,
                "brightness": round(brightness, 2),
                "sharpness": round(sharpness, 2),
            })

            if est_duration:
                progress = min(0.99, t / est_duration)
                if progress - last_progress >= 0.05:
                    last_progress = progress
                    emit({"type": "progress", "value": round(progress, 3)})
    finally:
        capture.release()
        hand.close()
        pose.close()

    duration = last_t + (1.0 / native_fps if native_fps > 0 else 0)
    if est_duration and abs(est_duration - duration) > 1.0 and last_t == 0:
        duration = est_duration
    readable = index > 0
    emit({
        "type": "result",
        "meta": {
            "durationSeconds": round(duration, 3) if readable else None,
            "width": width,
            "height": height,
            "fps": round(native_fps, 2) if native_fps else None,
            "readable": readable,
        },
        "observations": observations,
    })
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
