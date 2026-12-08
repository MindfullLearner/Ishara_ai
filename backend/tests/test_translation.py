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
def ctx(monkeypatch):
    # These tests exercise the full flow, so they switch on the sample recognizer.
    monkeypatch.setenv("ENABLE_SAMPLE_RECOGNIZER", "true")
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
    return {"Authorization": f"Bearer {create_access_token(u.id)}"}


def test_requires_login(ctx):
    c, *_ = ctx
    assert c.post("/api/translate", files={"file": ("a.mp4", MP4, "video/mp4")}).status_code == 401
    assert c.get("/api/translations").status_code == 401


def test_without_a_model_translate_saves_nothing(ctx, monkeypatch):
    c, db, u1, _ = ctx
    monkeypatch.delenv("ENABLE_SAMPLE_RECOGNIZER", raising=False)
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
    assert body["text_en"] and body["text_ur"] and body["model_name"] == "mock-recognizer-v0"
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
