"""Password management for Google-authenticated accounts.

Google-only accounts start with password_hash = NULL. They may set a first
ISHARA password (from a signed-in session, or through Forgot / Reset
password), after which both Google and email/password sign-in work. Accounts
that already have a password must always prove the current one, and the
Google flow never overwrites or clears a password.
"""
import os
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import unquote

os.environ["DATABASE_URL"] = "sqlite://"
os.environ.setdefault("JWT_SECRET_KEY", "test-only-secret-not-for-production")

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import main  # import before google_auth (main registers its router)
import google_auth
from main import app, get_db
from models import Base, User
from tests.test_google_auth import CLIENT_ID, FakeJWKS, challenge, id_token, me, sign_in

GOOGLE_EMAIL = "person@gmail.com"
FIRST_PASSWORD = "First#Pass123"
SECOND_PASSWORD = "Second#Pass456"


@pytest.fixture
def ctx(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine, expire_on_commit=False)()
    outbox = []

    def override_get_db():
        yield session

    def fake_send_email(recipient, subject, text_body, html_body=None):
        outbox.append({"to": recipient, "subject": subject, "text": text_body})

    monkeypatch.setenv("GOOGLE_CLIENT_ID", CLIENT_ID)
    monkeypatch.setattr(google_auth, "get_jwks_client", lambda: FakeJWKS())
    monkeypatch.setattr(main, "send_email", fake_send_email)
    app.dependency_overrides[get_db] = override_get_db
    yield {"db": session, "client": TestClient(app), "outbox": outbox}
    app.dependency_overrides.clear()
    session.close()
    engine.dispose()


def google_user(ctx):
    """Sign up with Google; return (user, auth headers)."""
    response = sign_in(ctx["client"], id_token(challenge(ctx["client"])))
    assert response.status_code == 200
    user = ctx["db"].query(User).filter_by(email=GOOGLE_EMAIL).one()
    return user, {"Authorization": f"Bearer {response.json()['access_token']}"}


def change(ctx, headers, **body):
    return ctx["client"].patch("/api/auth/me/password", json=body, headers=headers)


def login(ctx, password, email=GOOGLE_EMAIL):
    return ctx["client"].post("/api/auth/login", json={"email": email, "password": password})


def reset_token(mail) -> str:
    match = re.search(r"token=([A-Za-z0-9_\-%]+)", mail["text"])
    assert match, "email has no reset link"
    return unquote(match.group(1))


# ---- Google-only accounts --------------------------------------------------

def test_google_signup_has_no_password(ctx):
    user, headers = google_user(ctx)
    assert user.password_hash is None
    body = me(ctx["client"], headers["Authorization"].split()[1]).json()
    assert body["has_password"] is False
    assert "password_hash" not in body
    # No password exists, so no password can sign in.
    assert login(ctx, FIRST_PASSWORD).status_code == 401
    assert login(ctx, "").status_code in (401, 422)


def test_google_only_user_sets_first_password_without_current(ctx):
    user, headers = google_user(ctx)
    response = change(ctx, headers, new_password=FIRST_PASSWORD)
    assert response.status_code == 200
    assert "access_token" in response.json()
    ctx["db"].refresh(user)
    assert user.password_hash and user.password_hash != FIRST_PASSWORD
    assert main.password_hash.verify(FIRST_PASSWORD, user.password_hash)

    # The old session is signed out; the returned one works and reports the password.
    assert ctx["client"].get("/api/auth/me", headers=headers).status_code == 401
    fresh = {"Authorization": f"Bearer {response.json()['access_token']}"}
    assert ctx["client"].get("/api/auth/me", headers=fresh).json()["has_password"] is True

    # Both sign-in methods now work, and Google sign-in leaves the password alone.
    assert login(ctx, FIRST_PASSWORD).status_code == 200
    stored = user.password_hash
    assert sign_in(ctx["client"], id_token(challenge(ctx["client"]))).status_code == 200
    ctx["db"].refresh(user)
    assert user.password_hash == stored
    assert login(ctx, FIRST_PASSWORD).status_code == 200


def test_first_password_must_meet_policy(ctx):
    user, headers = google_user(ctx)
    for weak in ("short1!", "alllowercase1!", "NoDigitsHere!", "NoSymbol123"):
        assert change(ctx, headers, new_password=weak).status_code == 422
    ctx["db"].refresh(user)
    assert user.password_hash is None


def test_first_password_needs_a_session(ctx):
    google_user(ctx)
    assert ctx["client"].patch("/api/auth/me/password", json={"new_password": FIRST_PASSWORD}).status_code == 401


def test_google_only_user_sets_first_password_by_reset_email(ctx):
    user, _ = google_user(ctx)
    response = ctx["client"].post("/api/auth/forgot-password", json={"email": GOOGLE_EMAIL})
    assert response.status_code == 200
    assert ctx["outbox"][-1]["to"] == GOOGLE_EMAIL  # only the account's verified address
    token = reset_token(ctx["outbox"][-1])

    ok = ctx["client"].post("/api/auth/reset-password", json={"token": token, "new_password": FIRST_PASSWORD})
    assert ok.status_code == 200
    ctx["db"].refresh(user)
    assert user.google_sub == "google-sub-1"  # Google stays linked
    assert login(ctx, FIRST_PASSWORD).status_code == 200
    assert sign_in(ctx["client"], id_token(challenge(ctx["client"]))).status_code == 200

    # The link is single-use.
    reused = ctx["client"].post("/api/auth/reset-password", json={"token": token, "new_password": SECOND_PASSWORD})
    assert reused.status_code == 400
    assert login(ctx, FIRST_PASSWORD).status_code == 200


def test_expired_reset_token_is_rejected(ctx):
    user, _ = google_user(ctx)
    ctx["client"].post("/api/auth/forgot-password", json={"email": GOOGLE_EMAIL})
    token = reset_token(ctx["outbox"][-1])
    user.reset_token_expires = datetime.now(timezone.utc) - timedelta(minutes=1)
    ctx["db"].commit()
    response = ctx["client"].post("/api/auth/reset-password", json={"token": token, "new_password": FIRST_PASSWORD})
    assert response.status_code == 400
    ctx["db"].refresh(user)
    assert user.password_hash is None


def test_bogus_reset_token_is_rejected(ctx):
    user, _ = google_user(ctx)
    response = ctx["client"].post("/api/auth/reset-password", json={"token": "x" * 43, "new_password": FIRST_PASSWORD})
    assert response.status_code == 400
    ctx["db"].refresh(user)
    assert user.password_hash is None


def test_forgot_password_does_not_reveal_accounts(ctx):
    google_user(ctx)
    known = ctx["client"].post("/api/auth/forgot-password", json={"email": GOOGLE_EMAIL})
    unknown = ctx["client"].post("/api/auth/forgot-password", json={"email": "nobody@example.com"})
    assert known.status_code == unknown.status_code == 200
    assert known.json() == unknown.json()
    assert all(mail["to"] != "nobody@example.com" for mail in ctx["outbox"])


# ---- Accounts that already have a password ---------------------------------

def test_existing_password_requires_current_password(ctx):
    user, headers = google_user(ctx)
    headers = {"Authorization": f"Bearer {change(ctx, headers, new_password=FIRST_PASSWORD).json()['access_token']}"}

    missing = change(ctx, headers, new_password=SECOND_PASSWORD)
    assert missing.status_code == 400
    empty = change(ctx, headers, current_password="", new_password=SECOND_PASSWORD)
    assert empty.status_code == 400
    wrong = change(ctx, headers, current_password="Wrong#Pass789", new_password=SECOND_PASSWORD)
    assert wrong.status_code == 400
    assert wrong.json()["detail"] == "Current password is incorrect."
    ctx["db"].refresh(user)
    assert main.password_hash.verify(FIRST_PASSWORD, user.password_hash)

    same = change(ctx, headers, current_password=FIRST_PASSWORD, new_password=FIRST_PASSWORD)
    assert same.status_code == 400

    ok = change(ctx, headers, current_password=FIRST_PASSWORD, new_password=SECOND_PASSWORD)
    assert ok.status_code == 200
    assert login(ctx, FIRST_PASSWORD).status_code == 401
    assert login(ctx, SECOND_PASSWORD).status_code == 200


def test_password_account_change_still_works(ctx):
    owner = User(full_name="Owner", email="owner@example.com", role="user", status="active",
                 is_verified=True, failed_login_attempts=0,
                 password_hash=main.password_hash.hash(FIRST_PASSWORD))
    ctx["db"].add(owner)
    ctx["db"].commit()
    token = login(ctx, FIRST_PASSWORD, email="owner@example.com").json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    assert ctx["client"].get("/api/auth/me", headers=headers).json()["has_password"] is True
    assert change(ctx, headers, new_password=SECOND_PASSWORD).status_code == 400
    assert change(ctx, headers, current_password=FIRST_PASSWORD, new_password=SECOND_PASSWORD).status_code == 200
    assert login(ctx, SECOND_PASSWORD, email="owner@example.com").status_code == 200


def test_google_link_keeps_existing_password(ctx):
    owner = User(full_name="Owner", email=GOOGLE_EMAIL, role="user", status="active",
                 is_verified=True, failed_login_attempts=0,
                 password_hash=main.password_hash.hash(FIRST_PASSWORD))
    ctx["db"].add(owner)
    ctx["db"].commit()
    stored = owner.password_hash

    ticket = sign_in(ctx["client"], id_token(challenge(ctx["client"]))).json()["detail"]["link_ticket"]
    linked = ctx["client"].post("/api/auth/google/link", json={"link_ticket": ticket, "password": FIRST_PASSWORD})
    assert linked.status_code == 200
    assert sign_in(ctx["client"], id_token(challenge(ctx["client"]))).status_code == 200
    ctx["db"].refresh(owner)
    assert owner.password_hash == stored
    assert login(ctx, FIRST_PASSWORD).status_code == 200


def test_unknown_fields_are_rejected(ctx):
    _, headers = google_user(ctx)
    response = change(ctx, headers, new_password=FIRST_PASSWORD, password_hash="x")
    assert response.status_code == 422
