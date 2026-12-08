"""End-to-end auth/email flows against an in-memory SQLite DB.

No real email is sent: main.send_email is replaced by a recorder.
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

import main
from main import EmailDeliveryError, app, get_db
from models import Base, User

PASSWORD = "SecurePass1!"


@pytest.fixture
def ctx(monkeypatch):
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine, expire_on_commit=False)()

    def override_get_db():
        yield session

    outbox = []

    def fake_send_email(recipient, subject, text_body, html_body=None):
        outbox.append({"to": recipient, "subject": subject, "text": text_body})

    monkeypatch.setattr(main, "send_email", fake_send_email)
    app.dependency_overrides[get_db] = override_get_db
    yield {"db": session, "outbox": outbox, "client": TestClient(app)}
    app.dependency_overrides.clear()
    session.close()
    engine.dispose()


def token_from(mail) -> str:
    match = re.search(r"token=([A-Za-z0-9_\-%]+)", mail["text"])
    assert match, "email has no token link"
    return unquote(match.group(1))


def signup(client, email="new@example.com"):
    return client.post(
        "/api/auth/signup",
        json={"full_name": "New User", "email": email, "password": PASSWORD},
    )


def login(client, email="new@example.com", password=PASSWORD):
    return client.post("/api/auth/login", json={"email": email, "password": password})


def make_old(user):
    """Pretend the last verification link was issued long ago (skip cooldown)."""
    user.verification_token_expires = datetime.now(timezone.utc) + timedelta(hours=1)


def test_signup_rejects_invalid_email(ctx):
    response = ctx["client"].post(
        "/api/auth/signup",
        json={"full_name": "A User", "email": "not-an-email", "password": PASSWORD},
    )
    assert response.status_code == 422


def test_signup_stores_hashed_password_unverified_and_sends_email(ctx):
    response = signup(ctx["client"])
    assert response.status_code == 201
    assert response.json()["email_sent"] is True

    user = ctx["db"].query(User).filter_by(email="new@example.com").one()
    assert user.is_verified is False
    assert user.password_hash and PASSWORD not in user.password_hash
    assert user.password_hash.startswith("$argon2")
    assert len(ctx["outbox"]) == 1 and ctx["outbox"][0]["to"] == "new@example.com"


def test_login_blocked_until_verified_then_allowed(ctx):
    signup(ctx["client"])
    blocked = login(ctx["client"])
    assert blocked.status_code == 403
    assert "verify" in blocked.json()["detail"].lower()

    verify = ctx["client"].post(
        "/api/auth/verify-email", json={"token": token_from(ctx["outbox"][0])}
    )
    assert verify.status_code == 200

    allowed = login(ctx["client"])
    assert allowed.status_code == 200 and allowed.json()["access_token"]


def test_verification_link_cannot_be_reused(ctx):
    signup(ctx["client"])
    token = token_from(ctx["outbox"][0])
    assert ctx["client"].post("/api/auth/verify-email", json={"token": token}).status_code == 200
    again = ctx["client"].post("/api/auth/verify-email", json={"token": token})
    assert again.status_code == 400


def test_expired_verification_link_is_rejected(ctx):
    signup(ctx["client"])
    user = ctx["db"].query(User).filter_by(email="new@example.com").one()
    user.verification_token_expires = datetime.now(timezone.utc) - timedelta(minutes=1)
    ctx["db"].commit()
    response = ctx["client"].post(
        "/api/auth/verify-email", json={"token": token_from(ctx["outbox"][0])}
    )
    assert response.status_code == 400
    assert "expired" in response.json()["detail"].lower()


def test_smtp_failure_does_not_dead_end_signup(ctx, monkeypatch):
    def broken(*args, **kwargs):
        raise EmailDeliveryError("login rejected", ["SMTP_EMAIL", "SMTP_APP_PASSWORD"])

    monkeypatch.setattr(main, "send_email", broken)
    response = signup(ctx["client"])
    assert response.status_code == 201
    body = response.json()
    assert body["email_sent"] is False
    assert "resend" in body["message"].lower()
    assert ctx["db"].query(User).filter_by(email="new@example.com").count() == 1


def test_signup_again_with_unverified_email_resends_link(ctx):
    signup(ctx["client"])
    user = ctx["db"].query(User).filter_by(email="new@example.com").one()
    make_old(user)
    ctx["db"].commit()

    response = signup(ctx["client"])
    assert response.status_code == 200
    assert response.json()["status"] == "pending_verification"
    assert response.json()["email_sent"] is True
    assert len(ctx["outbox"]) == 2


def test_signup_with_verified_email_is_conflict(ctx):
    signup(ctx["client"])
    ctx["client"].post("/api/auth/verify-email", json={"token": token_from(ctx["outbox"][0])})
    assert signup(ctx["client"]).status_code == 409


def test_resend_verification_generic_and_cooldown(ctx):
    unknown = ctx["client"].post("/api/auth/resend-verification", json={"email": "nobody@example.com"})
    assert unknown.status_code == 200
    assert ctx["outbox"] == []

    signup(ctx["client"])
    # Immediately after signup the cooldown applies: no second email.
    ctx["client"].post("/api/auth/resend-verification", json={"email": "new@example.com"})
    assert len(ctx["outbox"]) == 1

    user = ctx["db"].query(User).filter_by(email="new@example.com").one()
    make_old(user)
    ctx["db"].commit()
    response = ctx["client"].post("/api/auth/resend-verification", json={"email": "new@example.com"})
    assert response.status_code == 200
    assert len(ctx["outbox"]) == 2

    # Only the newest link works.
    old_token = token_from(ctx["outbox"][0])
    assert ctx["client"].post("/api/auth/verify-email", json={"token": old_token}).status_code == 400
    new_token = token_from(ctx["outbox"][1])
    assert ctx["client"].post("/api/auth/verify-email", json={"token": new_token}).status_code == 200


def verified_client(ctx, email="new@example.com"):
    signup(ctx["client"], email)
    ctx["client"].post("/api/auth/verify-email", json={"token": token_from(ctx["outbox"][-1])})
    token = login(ctx["client"], email).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_wrong_password_and_lockout(ctx):
    verified_client(ctx)
    assert login(ctx["client"], password="WrongPass1").status_code == 401
    assert login(ctx["client"], password="WrongPass1").status_code == 401
    assert login(ctx["client"], password="WrongPass1").status_code == 423


def test_forgot_and_reset_password(ctx):
    verified_client(ctx)
    response = ctx["client"].post("/api/auth/forgot-password", json={"email": "new@example.com"})
    assert response.status_code == 200
    reset_token = token_from(ctx["outbox"][-1])

    done = ctx["client"].post(
        "/api/auth/reset-password",
        json={"token": reset_token, "new_password": "BrandNew2Pass!"},
    )
    assert done.status_code == 200
    assert login(ctx["client"]).status_code == 401
    assert login(ctx["client"], password="BrandNew2Pass!").status_code == 200
    reused = ctx["client"].post(
        "/api/auth/reset-password",
        json={"token": reset_token, "new_password": "Another3Pass!"},
    )
    assert reused.status_code == 400


def test_forgot_password_on_unverified_account_sends_verification_link(ctx):
    signup(ctx["client"])
    user = ctx["db"].query(User).filter_by(email="new@example.com").one()
    make_old(user)
    ctx["db"].commit()
    before = len(ctx["outbox"])
    response = ctx["client"].post("/api/auth/forgot-password", json={"email": "new@example.com"})
    assert response.status_code == 200
    assert len(ctx["outbox"]) == before + 1
    mail = ctx["outbox"][-1]
    assert "/verify-email?token=" in mail["text"]
    verified = ctx["client"].post("/api/auth/verify-email", json={"token": token_from(mail)})
    assert verified.status_code == 200


def test_forgot_password_unknown_email_sends_nothing(ctx):
    response = ctx["client"].post("/api/auth/forgot-password", json={"email": "nobody@example.com"})
    assert response.status_code == 200
    assert ctx["outbox"] == []


def test_forgot_password_reports_email_failure(ctx, monkeypatch):
    verified_client(ctx)

    def broken(*args, **kwargs):
        raise EmailDeliveryError("The email server rejected the sign-in.", ["SMTP_APP_PASSWORD"])

    monkeypatch.setattr(main, "send_email", broken)
    response = ctx["client"].post("/api/auth/forgot-password", json={"email": "new@example.com"})
    assert response.status_code == 503


def test_reset_link_uses_frontend_url(ctx, monkeypatch):
    monkeypatch.setattr(main, "FRONTEND_URL", "http://localhost:3000")
    verified_client(ctx)
    ctx["client"].post("/api/auth/forgot-password", json={"email": "new@example.com"})
    assert "http://localhost:3000/reset-password?token=" in ctx["outbox"][-1]["text"]


def test_change_password(ctx):
    headers = verified_client(ctx)
    wrong = ctx["client"].patch(
        "/api/auth/me/password",
        json={"current_password": "Nope1234", "new_password": "BrandNew2Pass!"},
        headers=headers,
    )
    assert wrong.status_code == 400
    ok = ctx["client"].patch(
        "/api/auth/me/password",
        json={"current_password": PASSWORD, "new_password": "BrandNew2Pass!"},
        headers=headers,
    )
    assert ok.status_code == 200
    assert login(ctx["client"], password="BrandNew2Pass!").status_code == 200


def test_email_change_stays_pending_until_confirmed(ctx):
    headers = verified_client(ctx)
    response = ctx["client"].put(
        "/api/auth/me",
        json={"full_name": "Renamed User", "email": "changed@example.com"},
        headers=headers,
    )
    assert response.status_code == 200
    body = response.json()
    assert body["email"] == "new@example.com"
    assert body["pending_email"] == "changed@example.com"
    assert body["full_name"] == "Renamed User"
    assert ctx["outbox"][-1]["to"] == "changed@example.com"

    # Old email still signs in while the change is pending.
    assert login(ctx["client"]).status_code == 200

    confirm = ctx["client"].post(
        "/api/auth/verify-email", json={"token": token_from(ctx["outbox"][-1])}
    )
    assert confirm.status_code == 200
    assert confirm.json()["type"] == "email_change"
    me = ctx["client"].get("/api/auth/me", headers=headers).json()
    assert me["email"] == "changed@example.com" and me["pending_email"] is None
    assert login(ctx["client"], email="changed@example.com").status_code == 200


def test_cancel_pending_email_change(ctx):
    headers = verified_client(ctx)
    ctx["client"].put(
        "/api/auth/me",
        json={"full_name": "New User", "email": "changed@example.com"},
        headers=headers,
    )
    cancelled = ctx["client"].delete("/api/auth/me/pending-email", headers=headers)
    assert cancelled.status_code == 200
    assert cancelled.json()["pending_email"] is None
    token = token_from(ctx["outbox"][-1])
    assert ctx["client"].post("/api/auth/verify-email", json={"token": token}).status_code == 400


def test_email_change_to_taken_address_is_conflict(ctx):
    verified_client(ctx, "other@example.com")
    headers = verified_client(ctx)
    response = ctx["client"].put(
        "/api/auth/me",
        json={"full_name": "New User", "email": "other@example.com"},
        headers=headers,
    )
    assert response.status_code == 409


def test_email_error_never_contains_setting_values():
    error = EmailDeliveryError("rejected", ["SMTP_EMAIL", "SMTP_APP_PASSWORD"])
    assert error.describe() == "rejected Check these .env settings: SMTP_EMAIL, SMTP_APP_PASSWORD."


def admin_headers(ctx, email="admin@example.com"):
    headers = verified_client(ctx, email)
    admin = ctx["db"].query(User).filter(User.email == email).one()
    admin.role = "admin"
    ctx["db"].commit()
    return headers


def test_admin_resends_pending_email_confirmation(ctx):
    user_headers = verified_client(ctx)
    ctx["client"].put(
        "/api/auth/me",
        json={"full_name": "New User", "email": "changed@example.com"},
        headers=user_headers,
    )
    user = ctx["db"].query(User).filter(User.email == "new@example.com").one()
    first_token = token_from(ctx["outbox"][-1])
    # Skip the resend cooldown, as if the first link went out a while ago.
    user.pending_email_token_expires = datetime.now(timezone.utc) + timedelta(hours=1)
    ctx["db"].commit()

    headers = admin_headers(ctx)
    response = ctx["client"].post(
        f"/api/admin/users/{user.id}/pending-email/resend", headers=headers
    )
    assert response.status_code == 200
    assert ctx["outbox"][-1]["to"] == "changed@example.com"
    new_token = token_from(ctx["outbox"][-1])
    assert new_token != first_token
    # The old link stops working; the new one confirms the change.
    assert ctx["client"].post("/api/auth/verify-email", json={"token": first_token}).status_code == 400
    assert ctx["client"].post("/api/auth/verify-email", json={"token": new_token}).status_code == 200


def test_admin_resend_rules(ctx):
    user_headers = verified_client(ctx)
    user = ctx["db"].query(User).filter(User.email == "new@example.com").one()
    headers = admin_headers(ctx)

    no_pending = ctx["client"].post(f"/api/admin/users/{user.id}/pending-email/resend", headers=headers)
    assert no_pending.status_code == 400
    missing = ctx["client"].post("/api/admin/users/999999/pending-email/resend", headers=headers)
    assert missing.status_code == 404
    not_admin = ctx["client"].post(f"/api/admin/users/{user.id}/pending-email/resend", headers=user_headers)
    assert not_admin.status_code == 403

    ctx["client"].put(
        "/api/auth/me",
        json={"full_name": "New User", "email": "changed@example.com"},
        headers=user_headers,
    )
    too_soon = ctx["client"].post(f"/api/admin/users/{user.id}/pending-email/resend", headers=headers)
    assert too_soon.status_code == 429


@pytest.mark.parametrize(
    "password, missing",
    [
        ("short1!A", None),
        ("Sh1!", "at least 8 characters"),
        ("lowercase1!", "uppercase"),
        ("UPPERCASE1!", "lowercase"),
        ("NoNumbers!!", "number"),
        ("NoSpecial12", "special character"),
    ],
)
def test_password_policy_enforced_by_backend(ctx, password, missing):
    response = ctx["client"].post(
        "/api/auth/signup",
        json={"full_name": "Policy User", "email": "policy@example.com", "password": password},
    )
    if missing is None:
        assert response.status_code == 201
    else:
        assert response.status_code == 422
        assert missing in response.text


def test_reset_password_enforces_policy(ctx):
    verified_client(ctx)
    ctx["client"].post("/api/auth/forgot-password", json={"email": "new@example.com"})
    token = token_from(ctx["outbox"][-1])
    weak = ctx["client"].post("/api/auth/reset-password", json={"token": token, "new_password": "Weakpass1"})
    assert weak.status_code == 422
    ok = ctx["client"].post("/api/auth/reset-password", json={"token": token, "new_password": "Strong#Pass1"})
    assert ok.status_code == 200


def test_existing_password_that_predates_policy_can_still_sign_in(ctx):
    verified_client(ctx)
    user = ctx["db"].query(User).filter_by(email="new@example.com").one()
    user.password_hash = main.password_hash.hash("OldRule123")
    ctx["db"].commit()
    assert login(ctx["client"], password="OldRule123").status_code == 200


def test_passwords_are_hashed_with_argon2id(ctx):
    signup(ctx["client"])
    user = ctx["db"].query(User).filter_by(email="new@example.com").one()
    assert user.password_hash.startswith("$argon2id$")
    assert PASSWORD not in user.password_hash


def test_password_change_signs_out_other_sessions(ctx):
    old_headers = verified_client(ctx)
    response = ctx["client"].patch(
        "/api/auth/me/password",
        json={"current_password": PASSWORD, "new_password": "Changed#Pass9"},
        headers=old_headers,
    )
    assert response.status_code == 200
    assert ctx["client"].get("/api/auth/me", headers=old_headers).status_code == 401
    new_headers = {"Authorization": f"Bearer {response.json()['access_token']}"}
    assert ctx["client"].get("/api/auth/me", headers=new_headers).status_code == 200


def test_password_reset_signs_out_existing_sessions(ctx):
    old_headers = verified_client(ctx)
    ctx["client"].post("/api/auth/forgot-password", json={"email": "new@example.com"})
    token = token_from(ctx["outbox"][-1])
    ctx["client"].post("/api/auth/reset-password", json={"token": token, "new_password": "Reset#Pass9"})
    assert ctx["client"].get("/api/auth/me", headers=old_headers).status_code == 401


def test_login_is_rate_limited_per_ip(ctx):
    codes = [login(ctx["client"], email="nobody@example.com").status_code for _ in range(11)]
    assert codes[:10] == [401] * 10
    assert codes[10] == 429


def test_security_headers_present(ctx):
    response = ctx["client"].get("/api/health")
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Frame-Options"] == "DENY"
    assert response.headers["Referrer-Policy"] == "no-referrer"
    auth = ctx["client"].post("/api/auth/forgot-password", json={"email": "x@example.com"})
    assert auth.headers["Cache-Control"] == "no-store"


def test_token_without_audience_or_version_is_rejected(ctx):
    import jwt as pyjwt
    verified_client(ctx)
    user = ctx["db"].query(User).filter_by(email="new@example.com").one()
    legacy = pyjwt.encode(
        {"sub": str(user.id), "exp": datetime.now(timezone.utc) + timedelta(minutes=5)},
        main.JWT_SECRET_KEY,
        algorithm="HS256",
    )
    assert ctx["client"].get("/api/auth/me", headers={"Authorization": f"Bearer {legacy}"}).status_code == 401


def test_verification_link_points_to_frontend_url(ctx, monkeypatch):
    monkeypatch.setattr(main, "FRONTEND_URL", "https://ishara.example.org")
    signup(ctx["client"])
    assert "https://ishara.example.org/verify-email?token=" in ctx["outbox"][-1]["text"]


def test_production_refuses_localhost_frontend_url(monkeypatch):
    monkeypatch.setattr(main, "IS_PRODUCTION", True)
    monkeypatch.setattr(main, "FRONTEND_URL", "http://localhost:3000")
    with pytest.raises(RuntimeError, match="FRONTEND_URL"):
        main._check_production_settings()
    monkeypatch.setattr(main, "FRONTEND_URL", "https://ishara.example.org")
    monkeypatch.setattr(main, "CORS_ORIGINS", ["https://ishara.example.org"])
    monkeypatch.setattr(main, "JWT_SECRET_KEY", "x" * 48)
    main._check_production_settings()


def test_validation_errors_never_echo_the_password(ctx):
    response = ctx["client"].post(
        "/api/auth/signup",
        json={"full_name": "Echo Test", "email": "echo@example.com", "password": "Secretpass1"},
    )
    assert response.status_code == 422
    assert "Secretpass1" not in response.text
    assert "special character" in response.text
