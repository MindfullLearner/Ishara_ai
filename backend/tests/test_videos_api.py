"""Upload validation, quality gate outcome, storage and access control.

The MediaPipe worker is replaced by synthetic observations, so these tests
run without MediaPipe or a real video.
"""
import os
os.environ["DATABASE_URL"] = "sqlite://"
os.environ.setdefault("JWT_SECRET_KEY", "test-only-secret-not-for-production")

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from main import app, create_access_token, get_db  # main first: it registers videos.py
import videos
from models import Base, ProcessingActivity, SystemLog, User, VideoAccessLog, VideoSubmission
from quality import runner
from storage import LocalVideoStorage, set_video_storage

MP4 = b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 200
WEBM = b"\x1a\x45\xdf\xa3" + b"\x00" * 200


def _pose():
    pts = [{"x": 0.5, "y": 0.5, "visibility": 1.0} for _ in range(33)]
    for i, (x, y) in {0: (0.5, 0.2), 11: (0.35, 0.4), 12: (0.65, 0.4), 13: (0.3, 0.6), 14: (0.7, 0.6)}.items():
        pts[i] = {"x": x, "y": y, "visibility": 1.0}
    return pts


def _hand(cx, side):
    return {"score": 0.9, "side": side, "points": [{"x": cx, "y": 0.5} for _ in range(21)]}


def frames(good=True, n=18):
    hands = [_hand(0.4, "left"), _hand(0.6, "right")] if good else []
    return [{"t": i / 6, "poses": [_pose()], "hands": hands, "brightness": 120, "sharpness": 80} for i in range(n)]


META = {"durationSeconds": 3.0, "width": 1280, "height": 720, "fps": 30, "readable": True}


@pytest.fixture
def ctx(tmp_path, monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, expire_on_commit=False)
    db = Session()
    u1 = User(full_name="A One", email="a@x.com", password_hash="x", role="user", status="active", is_verified=True)
    u2 = User(full_name="B Two", email="b@x.com", password_hash="x", role="user", status="active", is_verified=True)
    adm = User(full_name="Ad Min", email="admin@x.com", password_hash="x", role="admin", status="active", is_verified=True)
    db.add_all([u1, u2, adm]); db.commit()

    def override():
        s = Session()
        try:
            yield s
        finally:
            s.close()

    storage = LocalVideoStorage(tmp_path / "videos")
    set_video_storage(storage)
    monkeypatch.setattr(videos, "TEMP_DIR", tmp_path / "tmp")
    videos._attempts.clear(); videos._jobs.clear()
    state = {"frames": frames(True), "meta": META, "error": None}

    def fake_worker(path, on_progress=None):
        assert path.exists()
        if on_progress:
            on_progress(0.5)
        if state["error"]:
            raise state["error"]
        return state["meta"], state["frames"]

    monkeypatch.setattr(runner, "run_worker", fake_worker)
    app.dependency_overrides[get_db] = override
    yield TestClient(app), db, u1, u2, adm, storage, state, tmp_path
    app.dependency_overrides.clear()
    set_video_storage(None)


def auth(u):
    return {"Authorization": f"Bearer {create_access_token(u)}"}


def upload(c, user, data=MP4, name="clip.mp4", ctype="video/mp4", consent="true", source="upload"):
    return c.post("/api/videos", files={"file": (name, data, ctype)},
                  data={"consent": consent, "source": source}, headers=auth(user))


def job(c, user, job_id):
    r = c.get(f"/api/videos/jobs/{job_id}", headers=auth(user))
    assert r.status_code == 200, r.text
    return r.json()


def temp_files(tmp_path):
    d = tmp_path / "tmp"
    return list(d.iterdir()) if d.exists() else []


def test_requires_login(ctx):
    c, *_ = ctx
    assert c.post("/api/videos", files={"file": ("a.mp4", MP4, "video/mp4")}).status_code == 401
    assert c.get("/api/videos").status_code == 401
    assert c.get("/api/admin/videos").status_code == 401


def test_requires_consent(ctx):
    c, db, u1, *_ = ctx
    assert upload(c, u1, consent="false").status_code == 400


@pytest.mark.parametrize("name,data,ctype,code", [
    ("a.avi", MP4, "video/x-msvideo", 400),
    ("a.mp4", b"not a video at all....", "video/mp4", 400),
    ("a.webm", MP4, "video/webm", 400),
    ("a.mp4", MP4, "image/png", 400),
    ("a.mp4", b"", "video/mp4", 400),
])
def test_rejects_bad_files(ctx, name, data, ctype, code):
    c, db, u1, *_, tmp_path = ctx
    assert upload(c, u1, data=data, name=name, ctype=ctype).status_code == code
    assert temp_files(tmp_path) == []


def test_rejects_too_large(ctx, monkeypatch):
    c, db, u1, *_, tmp_path = ctx
    monkeypatch.setattr(videos, "upload_limits", lambda: {"maxSizeMB": 0.0001, "allowedExtensions": ["mp4"], "maxUploadsPerHour": 20})
    assert upload(c, u1, data=MP4 + b"\x00" * 500).status_code == 413
    assert temp_files(tmp_path) == []


def test_rate_limit(ctx, monkeypatch):
    c, db, u1, *_ = ctx
    monkeypatch.setattr(videos, "upload_limits", lambda: {"maxSizeMB": 100, "allowedExtensions": ["mp4"], "maxUploadsPerHour": 2})
    assert upload(c, u1).status_code == 202
    assert upload(c, u1).status_code == 202
    assert upload(c, u1).status_code == 429


def test_passing_video_is_deleted_after_check(ctx):
    """Privacy policy: a video is only needed for the check, so it is never kept."""
    c, db, u1, u2, adm, storage, state, tmp_path = ctx
    r = upload(c, u1, data=WEBM, name="rec.webm", ctype="video/webm;codecs=vp9", source="camera")
    assert r.status_code == 202, r.text
    j = job(c, u1, r.json()["job_id"])
    assert j["state"] == "done" and j["result"]["passed"]
    assert j["submission"] is None
    assert db.query(VideoSubmission).count() == 0
    assert temp_files(tmp_path) == []
    assert not any((tmp_path / "videos").rglob("*.*"))
    assert db.query(ProcessingActivity).filter_by(output_type="quality_check", status="completed").count() == 1
    log = db.query(SystemLog).filter_by(event="Video passed quality check").one()
    assert "deleted" in log.details


def test_temp_file_is_deleted_when_check_crashes(ctx):
    c, db, u1, u2, adm, storage, state, tmp_path = ctx
    state["error"] = RuntimeError("worker crashed")
    j = job(c, u1, upload(c, u1).json()["job_id"])
    assert j["state"] == "error"
    assert temp_files(tmp_path) == []
    assert db.query(VideoSubmission).count() == 0


def test_stale_temp_files_are_swept(ctx):
    c, db, u1, u2, adm, storage, state, tmp_path = ctx
    d = tmp_path / "tmp"
    d.mkdir(exist_ok=True)
    old = d / "leftover.mp4"
    old.write_bytes(MP4)
    os.utime(old, (0, 0))
    fresh = d / "fresh.mp4"
    fresh.write_bytes(MP4)
    assert videos.sweep_stale_temp_files(d) == 1
    assert not old.exists() and fresh.exists()


def test_status_reports_no_retention_and_no_training(ctx):
    c, db, u1, *_ = ctx
    body = c.get("/api/videos/quality/status", headers=auth(u1)).json()
    assert body["retention"] == "deleted_after_check" and body["used_for_training"] is False


def test_failing_video_is_deleted_and_logged(ctx):
    c, db, u1, u2, adm, storage, state, tmp_path = ctx
    state["frames"] = frames(False)
    j = job(c, u1, upload(c, u1).json()["job_id"])
    assert j["state"] == "done" and not j["result"]["passed"]
    assert j["result"]["reasons"][0]["code"] == "HANDS_NOT_VISIBLE"
    assert db.query(VideoSubmission).count() == 0
    assert temp_files(tmp_path) == []
    assert not any((tmp_path / "videos").rglob("*.mp4"))
    log = db.query(SystemLog).filter_by(event="Video rejected by quality check").one()
    assert "HANDS_NOT_VISIBLE" in log.details
    assert db.query(ProcessingActivity).filter_by(status="failed").count() == 1


def test_unavailable_worker_fails_closed(ctx):
    c, db, u1, u2, adm, storage, state, tmp_path = ctx
    state["error"] = runner.QualityUnavailable("no python")
    j = job(c, u1, upload(c, u1).json()["job_id"])
    assert j["state"] == "error" and j["result"]["reasons"][0]["code"] == "CHECK_UNAVAILABLE"
    assert db.query(VideoSubmission).count() == 0 and temp_files(tmp_path) == []


def test_unreadable_video(ctx):
    c, db, u1, u2, adm, storage, state, tmp_path = ctx
    state["error"] = runner.VideoUnreadable("bad")
    j = job(c, u1, upload(c, u1).json()["job_id"])
    assert j["result"]["reasons"][0]["code"] == "UNREADABLE"


def test_jobs_are_private(ctx):
    c, db, u1, u2, *_ = ctx
    job_id = upload(c, u1).json()["job_id"]
    assert c.get(f"/api/videos/jobs/{job_id}", headers=auth(u2)).status_code == 404


def _stored(c, db, user):
    """A submission kept from before the no-retention policy (no new ones are created)."""
    storage = videos.get_video_storage()
    source = storage.root.parent / f"legacy-{user.id}-{db.query(VideoSubmission).count()}.mp4"
    source.write_bytes(MP4)
    sub = VideoSubmission(user_id=user.id, file_key=storage.save_file(source, "mp4"), file_ext="mp4",
                          size_bytes=len(MP4), status="accepted", source="upload",
                          consent_given=True, quality_score=90)
    db.add(sub)
    db.commit()
    db.refresh(sub)
    return sub


def test_owner_can_list_stream_and_delete(ctx):
    c, db, u1, u2, adm, storage, *_ = ctx
    sub = _stored(c, db, u1)
    lst = c.get("/api/videos", headers=auth(u1)).json()
    assert [v["id"] for v in lst] == [sub.id] and "file_key" not in lst[0]
    r = c.get(f"/api/videos/{sub.id}/stream", headers=auth(u1))
    assert r.status_code == 200 and r.content.startswith(b"\x00\x00\x00\x18ftyp")
    assert "no-store" in r.headers["cache-control"]
    key = sub.file_key
    assert c.delete(f"/api/videos/{sub.id}", headers=auth(u1)).status_code == 204
    db.expire_all()
    assert db.query(VideoSubmission).count() == 0 and not storage.exists(key)


def test_other_users_cannot_access(ctx):
    c, db, u1, u2, *_ = ctx
    sub = _stored(c, db, u1)
    assert c.get(f"/api/videos/{sub.id}", headers=auth(u2)).status_code == 404
    assert c.get(f"/api/videos/{sub.id}/stream", headers=auth(u2)).status_code == 404
    assert c.delete(f"/api/videos/{sub.id}", headers=auth(u2)).status_code == 404
    assert c.get("/api/videos", headers=auth(u2)).json() == []
    assert c.get("/api/admin/videos", headers=auth(u2)).status_code == 403


def test_admin_stream_is_logged(ctx):
    c, db, u1, u2, adm, *_ = ctx
    sub = _stored(c, db, u1)
    assert c.get(f"/api/videos/{sub.id}/stream", headers=auth(adm)).status_code == 200
    assert c.get(f"/api/admin/videos/{sub.id}", headers=auth(adm)).status_code == 200
    actions = [x.action for x in db.query(VideoAccessLog).filter_by(submission_id=sub.id)]
    assert "stream" in actions and "view" in actions
    owner_view = c.get(f"/api/videos/{sub.id}/stream", headers=auth(u1))
    assert owner_view.status_code == 200
    assert db.query(VideoAccessLog).filter_by(actor_id=u1.id).count() == 0


def test_admin_list_filter_search_review_delete(ctx):
    c, db, u1, u2, adm, storage, *_ = ctx
    s1 = _stored(c, db, u1)
    s2 = _stored(c, db, u2)
    r = c.get("/api/admin/videos", headers=auth(adm)).json()
    assert r["total"] == 2 and r["counts"]["accepted"] == 2 and r["items"][0]["user"]["email"]
    assert c.get("/api/admin/videos?search=b@x", headers=auth(adm)).json()["total"] == 1
    assert c.get(f"/api/admin/videos?search=%23{s1.id}", headers=auth(adm)).json()["items"][0]["id"] == s1.id

    p = c.patch(f"/api/admin/videos/{s1.id}", json={"status": "approved", "notes": "Clear signing"}, headers=auth(adm))
    assert p.status_code == 200 and p.json()["status"] == "approved" and p.json()["reviewed_by"] == adm.id
    assert c.get("/api/admin/videos?status=approved", headers=auth(adm)).json()["total"] == 1
    assert c.patch(f"/api/admin/videos/{s1.id}", json={"status": "bogus"}, headers=auth(adm)).status_code == 422

    log = c.get(f"/api/admin/videos/{s1.id}/access-log", headers=auth(adm)).json()
    assert {"approve"} <= {x["action"] for x in log}

    key = s2.file_key
    assert c.delete(f"/api/admin/videos/{s2.id}", headers=auth(adm)).status_code == 204
    assert not storage.exists(key)
    assert db.query(SystemLog).filter_by(event="Video deleted by admin").count() == 1


def test_dashboard_summary_has_video_counts(ctx):
    c, db, u1, u2, adm, *_ = ctx
    _stored(c, db, u1)
    body = c.get("/api/admin/dashboard/summary", headers=auth(adm)).json()
    assert body["videos"]["total"] == 1 and body["videos"]["by_status"]["accepted"] == 1
    assert len(body["videos"]["latest"]) == 1


def test_signature_check_accepts_mov():
    assert videos.looks_like_allowed_video(b"\x00\x00\x00\x14ftypqt  ", "mov")
    assert videos.looks_like_allowed_video(b"\x00\x00\x00\x08wide\x00", "mov")
    assert not videos.looks_like_allowed_video(b"RIFF\x00\x00\x00\x00AVI ", "mp4")
