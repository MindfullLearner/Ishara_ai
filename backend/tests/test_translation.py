import os
os.environ["DATABASE_URL"] = "sqlite://"
os.environ.setdefault("JWT_SECRET_KEY", "test-only-secret-not-for-production")

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from main import app, create_access_token, get_db
from models import Base, ProcessingActivity, Translation, User

MP4 = b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 200
WEBM = b"\x1a\x45\xdf\xa3" + b"\x00" * 200


@pytest.fixture
def ctx(monkeypatch, tmp_path):
    # The app has no recognition model. These tests exercise the full flow with
    # a test-only stand-in; it exists only here, never in the application.
    import main
    monkeypatch.setattr(main, "recognizer_is_available", lambda: True)
    monkeypatch.setattr(main, "recognize_video", lambda path: {"text_en": "test", "text_ur": "ٹیسٹ", "confidence": 0.5})
    monkeypatch.setattr(main, "MODEL_NAME", "test-stub")
    # Never write test videos into the real private_uploads folder.
    monkeypatch.setattr(main, "TRANSLATION_DIR", tmp_path / "translation_inputs")
    (tmp_path / "translation_inputs").mkdir()
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, expire_on_commit=False)
    db = Session()
    u1 = User(full_name="A One", email="a@x.com", password_hash="x", role="user", status="active", is_verified=True)
    u2 = User(full_name="B Two", email="b@x.com", password_hash="x", role="user", status="active", is_verified=True)
    db.add_all([u1, u2]); db.commit()

    def override():
        s = Session()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = override
    yield TestClient(app), db, u1, u2
    app.dependency_overrides.clear()


def auth(u):
    return {"Authorization": f"Bearer {create_access_token(u)}"}


def test_requires_login(ctx):
    c, *_ = ctx
    assert c.post("/api/translate", files={"file": ("a.mp4", MP4, "video/mp4")}).status_code == 401
    assert c.get("/api/translations").status_code == 401


def test_without_a_model_translate_saves_nothing(ctx, monkeypatch):
    c, db, u1, _ = ctx
    import main
    monkeypatch.setattr(main, "recognizer_is_available", lambda: False)
    r = c.post("/api/translate?input_source=upload",
               files={"file": ("a.mp4", MP4, "video/mp4")}, headers=auth(u1))
    assert r.status_code == 503
    assert r.json()["detail"]["code"] == "RECOGNIZER_UNAVAILABLE"
    assert db.query(Translation).count() == 0
    assert db.query(ProcessingActivity).count() == 0


def test_translate_webm_with_codecs_header(ctx):
    c, db, u1, _ = ctx
    r = c.post("/api/translate?input_source=camera&clip_duration_seconds=4",
               files={"file": ("rec.webm", WEBM, "video/webm;codecs=vp9")}, headers=auth(u1))
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["text_en"] and body["text_ur"] and body["model_name"] == "test-stub"
    assert "video_path" not in body
    act = db.query(ProcessingActivity).filter_by(request_id=body["request_id"]).one()
    assert act.status == "completed" and act.clip_duration_seconds == 4


def test_rejects_fake_video_and_bad_type(ctx):
    c, _, u1, _ = ctx
    r = c.post("/api/translate", files={"file": ("a.mp4", b"not a video at all", "video/mp4")}, headers=auth(u1))
    assert r.status_code == 400
    r = c.post("/api/translate", files={"file": ("a.exe", MP4, "video/mp4")}, headers=auth(u1))
    assert r.status_code == 400
    r = c.post("/api/translate", files={"file": ("a.mp4", MP4, "text/plain")}, headers=auth(u1))
    assert r.status_code == 400


def test_history_is_private_per_user(ctx):
    c, _, u1, u2 = ctx
    r = c.post("/api/translate", files={"file": ("a.mp4", MP4, "video/mp4")}, headers=auth(u1))
    tid = r.json()["id"]
    assert len(c.get("/api/translations", headers=auth(u1)).json()) == 1
    assert c.get("/api/translations", headers=auth(u2)).json() == []
    assert c.get(f"/api/translations/{tid}", headers=auth(u2)).status_code == 404
    assert c.delete(f"/api/translations/{tid}", headers=auth(u2)).status_code == 404
    assert c.delete(f"/api/translations/{tid}", headers=auth(u1)).status_code == 204
    assert c.get("/api/translations", headers=auth(u1)).json() == []


def test_cors_allows_port_3000(ctx):
    c, *_ = ctx
    r = c.options("/api/auth/login", headers={"Origin": "http://localhost:3000",
                  "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type"})
    assert r.headers.get("access-control-allow-origin") == "http://localhost:3000"


def test_translation_input_video_is_deleted_after_recognition(ctx, tmp_path, monkeypatch):
    """Privacy policy: only the text result is kept, never the video."""
    import main
    c, db, u1, _ = ctx
    r = c.post("/api/translate?input_source=upload",
               files={"file": ("a.mp4", MP4, "video/mp4")}, headers=auth(u1))
    assert r.status_code == 201, r.text
    assert list(main.TRANSLATION_DIR.iterdir()) == []
    assert db.query(Translation).one().video_path is None


def test_translation_input_is_deleted_when_recognizer_fails(ctx, tmp_path, monkeypatch):
    import main

    def broken(path):
        raise RuntimeError("model crashed")

    monkeypatch.setattr(main, "recognize_video", broken)
    c, db, u1, _ = ctx
    r = c.post("/api/translate?input_source=upload",
               files={"file": ("a.mp4", MP4, "video/mp4")}, headers=auth(u1))
    assert r.status_code == 500
    assert list(main.TRANSLATION_DIR.iterdir()) == []
    assert db.query(Translation).count() == 0


def test_app_has_no_sample_recognizer(monkeypatch):
    """No fabricated output: even the old demo switch does not enable a recognizer."""
    import recognizer
    monkeypatch.setenv("ENABLE_SAMPLE_RECOGNIZER", "true")
    assert recognizer.is_available() is False
    with pytest.raises(recognizer.RecognizerUnavailable):
        recognizer.recognize_video("anything.mp4")
