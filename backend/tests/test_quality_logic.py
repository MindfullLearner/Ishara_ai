"""Quality-gate logic with synthetic landmark data (no MediaPipe needed)."""
import copy

import pytest

from quality.criteria import load_criteria
from quality.evaluate import evaluate_clip, evaluate_frame

C = load_criteria()


def pose(shift_y=0.0, visible=1.0):
    pts = [{"x": 0.5, "y": 0.5, "visibility": visible} for _ in range(33)]
    pts[0] = {"x": 0.5, "y": 0.2 + shift_y, "visibility": visible}     # nose
    pts[11] = {"x": 0.35, "y": 0.4 + shift_y, "visibility": visible}   # shoulders
    pts[12] = {"x": 0.65, "y": 0.4 + shift_y, "visibility": visible}
    pts[13] = {"x": 0.3, "y": 0.6 + shift_y, "visibility": visible}    # elbows
    pts[14] = {"x": 0.7, "y": 0.6 + shift_y, "visibility": visible}
    pts[15] = {"x": 0.4, "y": 0.55, "visibility": visible}             # wrists
    pts[16] = {"x": 0.6, "y": 0.55, "visibility": visible}
    return pts


def other_person():
    return [dict(p, x=p["x"] + 0.3) for p in pose()]


def hand(cx, cy, side, spread=0.05, score=0.9):
    return {"score": score, "side": side,
            "points": [{"x": cx + spread * ((i % 5) - 2) / 2, "y": cy + spread * ((i // 5) - 2) / 2} for i in range(21)]}


def good(t=0.0):
    return {"t": t, "poses": [pose()], "hands": [hand(0.4, 0.5, "left"), hand(0.6, 0.5, "right")],
            "brightness": 120, "sharpness": 80}


META = {"durationSeconds": 3.0, "width": 1280, "height": 720, "fps": 30, "readable": True}


def clip(frames):
    return [dict(f, t=i / 6) for i, f in enumerate(frames)]


def test_good_frame_passes():
    v = evaluate_frame(good(), C)
    assert v["passed"] and v["handsInFrame"] == 2 and v["people"] == 1


def test_no_person():
    f = good(); f["poses"] = []; f["hands"] = []
    assert "NO_PERSON" in evaluate_frame(f, C)["issues"]


def test_multiple_people():
    f = good(); f["poses"] = [pose(), other_person()]
    assert "MULTIPLE_PEOPLE" in evaluate_frame(f, C)["issues"]


def test_upper_body_cut_off_when_head_outside():
    f = good(); f["poses"] = [pose(shift_y=-0.25)]
    assert "UPPER_BODY_CUT_OFF" in evaluate_frame(f, C)["issues"]


def test_upper_body_cut_off_when_low_visibility():
    f = good(); p = pose(); p[13]["visibility"] = 0.1; f["poses"] = [p]
    assert "UPPER_BODY_CUT_OFF" in evaluate_frame(f, C)["issues"]


def test_one_handed_signing_passes():
    f = good(); f["hands"] = [hand(0.6, 0.5, "right")]
    v = evaluate_frame(f, C)
    assert v["passed"] and v["handsInFrame"] == 1


def test_two_handed_signing_passes():
    v = evaluate_frame(good(), C)
    assert v["passed"] and v["handsInFrame"] == 2


def test_hand_partly_outside_is_cut_off_with_side():
    f = good(); f["hands"] = [hand(0.99, 0.5, "right")]
    v = evaluate_frame(f, C)
    assert "HANDS_CUT_OFF" in v["issues"] and v["cutOffSides"] == ["right"]


def test_missing_hand_with_wrist_outside_is_cut_off():
    f = good(); p = pose(); p[16] = {"x": 1.05, "y": 0.5, "visibility": 0.3}
    f["poses"] = [p]; f["hands"] = []
    v = evaluate_frame(f, C)
    assert "HANDS_CUT_OFF" in v["issues"] and "right" in v["cutOffSides"]


def test_no_hands_visible():
    f = good(); f["hands"] = []
    assert "HANDS_NOT_VISIBLE" in evaluate_frame(f, C)["issues"]


def test_low_confidence_hand_ignored():
    f = good(); f["hands"] = [hand(0.6, 0.5, "right", score=0.1)]
    assert not evaluate_frame(f, C)["passed"]


@pytest.mark.parametrize("brightness,code", [(10, "TOO_DARK"), (250, "TOO_BRIGHT")])
def test_lighting(brightness, code):
    f = good(); f["brightness"] = brightness
    assert code in evaluate_frame(f, C)["issues"]


def test_blur():
    f = good(); f["sharpness"] = 1
    assert "TOO_BLURRY" in evaluate_frame(f, C)["issues"]


def test_missing_metrics_are_skipped():
    f = good(); f["brightness"] = None; f["sharpness"] = None
    assert evaluate_frame(f, C)["passed"]


def test_clip_passes_with_all_good_frames():
    r = evaluate_clip(META, clip([good()] * 18), C)
    assert r["passed"] and r["score"] == 100 and r["reasons"] == []


def test_clip_fails_and_explains_missing_hands():
    bad = good(); bad["hands"] = []
    r = evaluate_clip(META, clip([good()] * 6 + [bad] * 12), C)
    assert not r["passed"]
    assert r["reasons"][0]["code"] == "HANDS_NOT_VISIBLE"
    assert r["reasons"][0]["tip"] and r["reasons"][0]["message"]


def test_short_hand_gap_is_forgiven():
    bad = good(); bad["hands"] = [bad["hands"][0]]
    frames = [good()] * 4 + [bad] * 2 + [good()] * 4      # 2 frames = 0.33 s gap
    r = evaluate_clip(META, clip(frames), C)
    assert r["passed"] and r["passRatio"] == 1.0


def test_long_hand_gap_is_not_forgiven():
    bad = good(); bad["hands"] = []
    frames = [good()] * 3 + [bad] * 6 + [good()] * 3       # 1 s gap
    r = evaluate_clip(META, clip(frames), C)
    assert not r["passed"]


def test_seventy_percent_threshold():
    bad = good(); bad["poses"] = [pose(), other_person()]
    ok = evaluate_clip(META, clip([good()] * 7 + [bad] * 3), C)
    no = evaluate_clip(META, clip([good()] * 6 + [bad] * 4), C)
    assert ok["passed"] and not no["passed"]
    assert no["reasons"][0]["code"] == "MULTIPLE_PEOPLE"


def test_too_short_clip():
    r = evaluate_clip(dict(META, durationSeconds=1.0), clip([good()] * 6), C)
    assert not r["passed"] and r["reasons"][0]["code"] == "TOO_SHORT" and r["score"] == 0


def test_too_long_clip():
    r = evaluate_clip(dict(META, durationSeconds=61), clip([good()] * 6), C)
    assert [x["code"] for x in r["reasons"]] == ["TOO_LONG"]


def test_low_resolution():
    r = evaluate_clip(dict(META, width=640, height=360), clip([good()] * 12), C)
    assert "LOW_RESOLUTION" in [x["code"] for x in r["reasons"]]


def test_unreadable():
    r = evaluate_clip({"readable": False}, [], C)
    assert not r["passed"] and r["reasons"][0]["code"] == "UNREADABLE"


def test_no_person_hides_redundant_hand_reasons():
    empty = {"t": 0, "poses": [], "hands": [], "brightness": 120, "sharpness": 80}
    r = evaluate_clip(META, clip([empty] * 12), C)
    codes = [x["code"] for x in r["reasons"]]
    assert codes == ["NO_PERSON"]


def test_criteria_has_reason_text_for_every_code():
    from quality.evaluate import REASON_PRIORITY
    for code in REASON_PRIORITY + ["CHECK_UNAVAILABLE"]:
        assert C["reasons"][code]["message"] and C["reasons"][code]["tip"]


def test_duplicate_pose_of_same_person_is_one_person():
    f = good(); dup = pose(); dup[11]["x"] += 0.02
    f["poses"] = [pose(), dup]
    v = evaluate_frame(f, C)
    assert v["people"] == 1 and v["passed"]


def test_small_ghost_pose_on_the_hands_is_not_a_second_person():
    f = good()
    ghost = [{"x": 0.62 + 0.001 * i, "y": 0.8 + 0.002 * (i % 10), "visibility": 0.8} for i in range(33)]
    f["poses"] = [pose(), ghost]
    assert evaluate_frame(f, C)["people"] == 1
