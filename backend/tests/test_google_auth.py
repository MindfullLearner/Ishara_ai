"""Google Sign-In: server-side ID-token verification and safe account linking.

Google's signing keys are replaced by a locally generated RSA key, so these
tests check the real verification code (signature, issuer, audience, expiry,
nonce) without network access or real Google credentials.
"""
import os
from datetime import datetime, timedelta, timezone

os.environ["DATABASE_URL"] = "sqlite://"
os.environ.setdefault("JWT_SECRET_KEY", "test-only-secret-not-for-production")

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import google_auth
import main
from main import app, get_db
from models import Base, User

CLIENT_ID = "1234567890-test.apps.googleusercontent.com"
GOOGLE_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
ATTACKER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


class FakeJWKS:
    def get_signing_key_from_jwt(self, token):
        return type("Key", (), {"key": GOOGLE_KEY.public_key()})()


@pytest.fixture
def ctx(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine, expire_on_commit=False)()

    def override_get_db():
        yield session

    monkeypatch.setenv("GOOGLE_CLIENT_ID", CLIENT_ID)
    monkeypatch.setattr(google_auth, "get_jwks_client", lambda: FakeJWKS())
    monkeypatch.setattr(main, "send_email", lambda *a, **k: None)
    app.dependency_overrides[get_db] = override_get_db
    yield {"db": session, "client": TestClient(app)}
    app.dependency_overrides.clear()
    session.close()
    engine.dispose()


def challenge(client) -> str:
    response = client.post("/api/auth/google/challenge")
    assert response.status_code == 200
    assert response.json()["client_id"] == CLIENT_ID
    return response.json()["nonce"]


def id_token(nonce_value, *, sub="google-sub-1", email="person@gmail.com", key=GOOGLE_KEY, **overrides):
    now = datetime.now(timezone.utc)
    claims = {
        "iss": "https://accounts.google.com",
        "aud": CLIENT_ID,
        "sub": sub,
        "email": email,
        "email_verified": True,
        "name": "Google Person",
        "nonce": nonce_value,
        "iat": now,
        "exp": now + timedelta(minutes=5),
    }
    claims.update(overrides)
    claims = {k: v for k, v in claims.items() if v is not None}
    return jwt.encode(claims, key, algorithm="RS256")


def sign_in(client, token):
    return client.post("/api/auth/google", json={"credential": token})


def me(client, access_token):
    return client.get("/api/auth/me", headers={"Authorization": f"Bearer {access_token}"})


def test_not_configured_returns_503(ctx, monkeypatch):
    monkeypatch.delenv("GOOGLE_CLIENT_ID")
    response = ctx["client"].post("/api/auth/google/challenge")
    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "GOOGLE_NOT_CONFIGURED"


def test_new_google_user_is_created_verified_without_password(ctx):
    response = sign_in(ctx["client"], id_token(challenge(ctx["client"])))
    assert response.status_code == 200
    user = ctx["db"].query(User).filter_by(email="person@gmail.com").one()
    assert user.google_sub == "google-sub-1"
    assert user.is_verified is True
    assert user.password_hash is None
    assert me(ctx["client"], response.json()["access_token"]).status_code == 200


def test_returning_google_user_signs_in(ctx):
    sign_in(ctx["client"], id_token(challenge(ctx["client"])))
    again = sign_in(ctx["client"], id_token(challenge(ctx["client"])))
    assert again.status_code == 200
    assert ctx["db"].query(User).count() == 1


@pytest.mark.parametrize(
    "overrides, expected",
    [
        ({"aud": "someone-elses-client-id"}, 401),
        ({"iss": "https://evil.example.com"}, 401),
        ({"exp": datetime.now(timezone.utc) - timedelta(minutes=5)}, 401),
        ({"email_verified": False}, 403),
        ({"nonce": None}, 401),
    ],
)
def test_invalid_tokens_are_rejected(ctx, overrides, expected):
    response = sign_in(ctx["client"], id_token(challenge(ctx["client"]), **overrides))
    assert response.status_code == expected
    assert ctx["db"].query(User).count() == 0


def test_token_signed_by_another_key_is_rejected(ctx):
    response = sign_in(ctx["client"], id_token(challenge(ctx["client"]), key=ATTACKER_KEY))
    assert response.status_code == 401
    assert response.json()["detail"]["code"] == "GOOGLE_TOKEN_INVALID"


def test_unknown_nonce_is_rejected(ctx):
    response = sign_in(ctx["client"], id_token("a-nonce-the-server-never-issued"))
    assert response.status_code == 401
    assert response.json()["detail"]["code"] == "GOOGLE_NONCE_INVALID"


def test_nonce_cannot_be_replayed(ctx):
    token = id_token(challenge(ctx["client"]))
    assert sign_in(ctx["client"], token).status_code == 200
    replay = sign_in(ctx["client"], token)
    assert replay.status_code == 401
    assert replay.json()["detail"]["code"] == "GOOGLE_NONCE_INVALID"


def test_existing_email_is_not_linked_without_password(ctx):
    owner = User(full_name="Owner", email="person@gmail.com", role="user", status="active",
                 is_verified=True, failed_login_attempts=0,
                 password_hash=main.password_hash.hash("Owner#Pass1"))
    ctx["db"].add(owner)
    ctx["db"].commit()

    response = sign_in(ctx["client"], id_token(challenge(ctx["client"]), sub="attacker-sub"))
    assert response.status_code == 409
    detail = response.json()["detail"]
    assert detail["code"] == "GOOGLE_LINK_REQUIRED"
    assert "access_token" not in response.text
    ctx["db"].refresh(owner)
    assert owner.google_sub is None

    wrong = ctx["client"].post("/api/auth/google/link",
                               json={"link_ticket": detail["link_ticket"], "password": "Wrong#Pass1"})
    assert wrong.status_code == 401
    ctx["db"].refresh(owner)
    assert owner.google_sub is None

    ok = ctx["client"].post("/api/auth/google/link",
                            json={"link_ticket": detail["link_ticket"], "password": "Owner#Pass1"})
    assert ok.status_code == 200
    ctx["db"].refresh(owner)
    assert owner.google_sub == "attacker-sub"


def test_link_ticket_is_not_an_access_token(ctx):
    owner = User(full_name="Owner", email="person@gmail.com", role="user", status="active",
                 is_verified=True, failed_login_attempts=0,
                 password_hash=main.password_hash.hash("Owner#Pass1"))
    ctx["db"].add(owner)
    ctx["db"].commit()
    ticket = sign_in(ctx["client"], id_token(challenge(ctx["client"]))).json()["detail"]["link_ticket"]
    assert me(ctx["client"], ticket).status_code == 401


def test_suspended_google_user_cannot_sign_in(ctx):
    sign_in(ctx["client"], id_token(challenge(ctx["client"])))
    user = ctx["db"].query(User).one()
    user.status = "suspended"
    ctx["db"].commit()
    response = sign_in(ctx["client"], id_token(challenge(ctx["client"])))
    assert response.status_code == 403


def test_config_reports_enabled_state(ctx, monkeypatch):
    assert ctx["client"].get("/api/auth/google/config").json() == {"enabled": True}
    monkeypatch.delenv("GOOGLE_CLIENT_ID")
    assert ctx["client"].get("/api/auth/google/config").json() == {"enabled": False}
