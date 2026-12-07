"""Pure quality-gate logic shared by the API process and the MediaPipe worker.

Standard library only, so it runs under both the main backend Python and the
separate Python 3.12 worker environment. The browser has a line-by-line twin
in frontend/src/quality/evaluate.js; both read config/quality-criteria.json.

A *frame observation* is a plain dict:
    {
      "t": 1.25,                      # seconds
      "poses": [[{"x","y","visibility"}, ...33], ...],   # one list per person
      "hands": [{"score": 0.9, "side": "left"|"right"|None,
                 "points": [{"x","y"}, ...21]}, ...],
      "brightness": 0-255 or None,
      "sharpness": float or None,
    }
Coordinates are normalised (0..1) to the video frame.
"""
from __future__ import annotations

import math
from typing import Any

HAND_ISSUES = {"HANDS_NOT_VISIBLE", "HANDS_CUT_OFF"}


def _round_half_up(value: float, digits: int = 0) -> float:
    """Same rounding as JavaScript Math.round (Python's round() is banker's)."""
    factor = 10 ** digits
    return math.floor(value * factor + 0.5) / factor

# Order decides which reason is shown first when several apply equally.
REASON_PRIORITY = [
    "UNREADABLE",
    "TOO_SHORT",
    "TOO_LONG",
    "LOW_RESOLUTION",
    "NO_PERSON",
    "MULTIPLE_PEOPLE",
    "TOO_DARK",
    "TOO_BRIGHT",
    "TOO_BLURRY",
    "UPPER_BODY_CUT_OFF",
    "HANDS_CUT_OFF",
    "HANDS_NOT_VISIBLE",
]

POSE_LEFT_WRIST = 15
POSE_RIGHT_WRIST = 16


def _inside(point: dict, margin: float) -> bool:
    x, y = point.get("x"), point.get("y")
    if x is None or y is None:
        return False
    return margin <= x <= 1 - margin and margin <= y <= 1 - margin


def _visible(point: dict, min_vis: float) -> bool:
    vis = point.get("visibility")
    return vis is None or vis >= min_vis


def _pose_center(pose: list) -> tuple[float, float]:
    if len(pose) > 12 and pose[11] and pose[12]:
        return ((pose[11]["x"] + pose[12]["x"]) / 2, (pose[11]["y"] + pose[12]["y"]) / 2)
    first = pose[0] if pose else {"x": 0, "y": 0}
    return (first["x"], first["y"])


def _clamp01(v: float) -> float:
    return min(1.0, max(0.0, v))


def _pose_box(pose: list) -> tuple[float, float, float, float]:
    xs = [_clamp01(p["x"]) for p in pose]
    ys = [_clamp01(p["y"]) for p in pose]
    return min(xs), min(ys), max(xs), max(ys)


def _is_same_person(candidate: list, kept: list, f: dict) -> bool:
    ax, ay = _pose_center(candidate)
    bx, by = _pose_center(kept)
    if math.hypot(ax - bx, ay - by) <= f.get("duplicatePoseDistance", 0):
        return True
    cx0, cy0, cx1, cy1 = _pose_box(candidate)
    kx0, ky0, kx1, ky1 = _pose_box(kept)
    c_area = max(1e-6, (cx1 - cx0) * (cy1 - cy0))
    ix = max(0.0, min(cx1, kx1) - max(cx0, kx0))
    iy = max(0.0, min(cy1, ky1) - max(cy0, ky0))
    if (ix * iy) / c_area >= f.get("secondPersonMaxOverlap", 1.01):
        return True
    # A tiny "pose" (often fitted to the signer's own hands) is not a person.
    return (cy1 - cy0) < f.get("secondPersonMinScale", 0) * (ky1 - ky0)


def distinct_poses(poses: list, f: dict) -> list:
    """Drop duplicate/ghost poses; only clearly separate, person-sized ones count."""
    kept: list = []
    for pose in poses or []:
        if all(not _is_same_person(pose, k, f) for k in kept):
            kept.append(pose)
    return kept


def evaluate_frame(obs: dict, criteria: dict) -> dict:
    """Return {"passed", "issues", "handsInFrame", "cutOffSides", "people"}."""
    f = criteria["frame"]
    margin = f["edgeMargin"]
    min_vis = f["minLandmarkVisibility"]
    issues: list[str] = []
    cut_off_sides: list[str] = []

    poses = distinct_poses(obs.get("poses") or [], f)
    people = len(poses)
    if people == 0:
        issues.append("NO_PERSON")
    elif people > 1:
        issues.append("MULTIPLE_PEOPLE")

    pose = poses[0] if poses else None
    if pose is not None:
        for idx in f["upperBodyLandmarks"]:
            point = pose[idx] if idx < len(pose) else None
            if point is None or not _visible(point, min_vis) or not _inside(point, margin):
                issues.append("UPPER_BODY_CUT_OFF")
                break

    hands = [h for h in (obs.get("hands") or []) if (h.get("score") or 0) >= f["minHandConfidence"]]
    full = 0
    for hand in hands:
        points = hand.get("points") or []
        if points and all(_inside(p, margin) for p in points):
            full += 1
        else:
            cut_off_sides.append(hand.get("side") or "unknown")

    if pose is not None and len(hands) < f["requiredHands"]:
        # A wrist the pose model places outside the frame = hand cut off.
        seen = {h.get("side") for h in hands}
        for idx, side in ((POSE_LEFT_WRIST, "left"), (POSE_RIGHT_WRIST, "right")):
            wrist = pose[idx] if idx < len(pose) else None
            if side in seen or wrist is None:
                continue
            if not _inside(wrist, margin):
                cut_off_sides.append(side)

    if full < f["requiredHands"]:
        issues.append("HANDS_CUT_OFF" if cut_off_sides else "HANDS_NOT_VISIBLE")

    brightness = obs.get("brightness")
    if brightness is not None:
        if brightness < f["minBrightness"]:
            issues.append("TOO_DARK")
        elif brightness > f["maxBrightness"]:
            issues.append("TOO_BRIGHT")

    sharpness = obs.get("sharpness")
    if sharpness is not None and sharpness < f["minSharpness"]:
        issues.append("TOO_BLURRY")

    return {
        "passed": not issues,
        "issues": issues,
        "handsInFrame": full,
        "cutOffSides": sorted(set(cut_off_sides)),
        "people": people,
    }


def _forgive_hand_gaps(times: list[float], verdicts: list[dict], tolerance: float) -> list[bool]:
    """Short hand-only failures between two passing frames still count as passing."""
    passed = [v["passed"] for v in verdicts]
    n = len(verdicts)
    i = 0
    while i < n:
        if passed[i]:
            i += 1
            continue
        j = i
        while j < n and not verdicts[j]["passed"]:
            j += 1
        run = verdicts[i:j]
        hand_only = all(set(v["issues"]) <= HAND_ISSUES for v in run)
        bounded = i > 0 and j < n
        if hand_only and bounded and (times[j] - times[i - 1]) <= tolerance + 1e-9 + _step(times):
            for k in range(i, j):
                passed[k] = True
        i = j
    return passed


def _step(times: list[float]) -> float:
    return (times[1] - times[0]) if len(times) > 1 else 0.0


def reason(code: str, criteria: dict, ratio: float | None = None) -> dict:
    info = criteria["reasons"].get(code, {})
    item = {"code": code, "message": info.get("message", code), "tip": info.get("tip", "")}
    if ratio is not None:
        item["ratio"] = _round_half_up(ratio, 3)
    return item


def _ordered(codes: list[str]) -> list[str]:
    return sorted(codes, key=lambda c: REASON_PRIORITY.index(c) if c in REASON_PRIORITY else 99)


def evaluate_clip(meta: dict, observations: list[dict], criteria: dict) -> dict:
    """Aggregate per-frame observations into the final structured result.

    meta: {"durationSeconds", "width", "height", "fps", "readable"}
    """
    c = criteria["clip"]
    duration = meta.get("durationSeconds")
    width, height = meta.get("width") or 0, meta.get("height") or 0
    meta_codes: list[str] = []

    if not meta.get("readable", True) or not observations and not duration:
        meta_codes.append("UNREADABLE")
    else:
        if duration is not None and duration < c["minDurationSeconds"]:
            meta_codes.append("TOO_SHORT")
        if duration is not None and duration > c["maxDurationSeconds"]:
            meta_codes.append("TOO_LONG")
        if width and height and min(width, height) < c["minShortSidePixels"]:
            meta_codes.append("LOW_RESOLUTION")

    verdicts = [evaluate_frame(o, criteria) for o in observations]
    times = [float(o.get("t") or 0) for o in observations]
    passed_flags = _forgive_hand_gaps(times, verdicts, c["handGapToleranceSeconds"])
    total = len(verdicts)
    pass_ratio = (sum(passed_flags) / total) if total else 0.0

    counts: dict[str, int] = {}
    for v, ok in zip(verdicts, passed_flags):
        if ok:
            continue
        for code in v["issues"]:
            counts[code] = counts.get(code, 0) + 1

    def ratio_of(predicate) -> float:
        return _round_half_up(sum(1 for v in verdicts if predicate(v)) / total, 3) if total else 0.0

    stats = {
        "handsRatio": ratio_of(lambda v: v["handsInFrame"] >= criteria["frame"]["requiredHands"]),
        "upperBodyRatio": ratio_of(lambda v: v["people"] >= 1 and "UPPER_BODY_CUT_OFF" not in v["issues"]),
        "singlePersonRatio": ratio_of(lambda v: v["people"] == 1),
        "lightingOkRatio": ratio_of(lambda v: not ({"TOO_DARK", "TOO_BRIGHT"} & set(v["issues"]))),
        "sharpRatio": ratio_of(lambda v: "TOO_BLURRY" not in v["issues"]),
    }

    if total == 0 and "UNREADABLE" not in meta_codes:
        meta_codes.append("UNREADABLE")

    frames_ok = total > 0 and pass_ratio >= c["minPassRatio"]
    passed = frames_ok and not meta_codes

    reasons: list[dict] = [reason(code, criteria) for code in _ordered(meta_codes)]
    if not frames_ok and total:
        min_ratio = c["reasonMinRatio"]
        frame_codes = [code for code, n in counts.items() if n / total >= min_ratio]
        if not frame_codes and counts:
            frame_codes = [max(counts, key=counts.get)]
        frame_codes.sort(key=lambda code: (-counts[code], REASON_PRIORITY.index(code) if code in REASON_PRIORITY else 99))
        # Hand reasons are redundant when nobody is in view.
        if "NO_PERSON" in frame_codes:
            frame_codes = [x for x in frame_codes if x not in HAND_ISSUES | {"UPPER_BODY_CUT_OFF"}]
        reasons += [reason(code, criteria, counts[code] / total) for code in frame_codes[:3]]

    score = 0 if meta_codes else int(_round_half_up(pass_ratio * 100))

    return {
        "passed": passed,
        "score": score,
        "passRatio": _round_half_up(pass_ratio, 3),
        "framesChecked": total,
        "durationSeconds": _round_half_up(duration, 2) if duration is not None else None,
        "width": width or None,
        "height": height or None,
        "fps": meta.get("fps"),
        "reasons": [] if passed else reasons,
        "stats": stats,
        "criteriaVersion": criteria.get("version"),
    }


def unavailable_result(criteria: dict, detail: str | None = None) -> dict[str, Any]:
    result = {
        "passed": False,
        "score": 0,
        "passRatio": 0,
        "framesChecked": 0,
        "durationSeconds": None,
        "width": None,
        "height": None,
        "fps": None,
        "reasons": [reason("CHECK_UNAVAILABLE", criteria)],
        "stats": {},
        "criteriaVersion": criteria.get("version"),
        "unavailable": True,
    }
    if detail:
        result["detail"] = detail
    return result
