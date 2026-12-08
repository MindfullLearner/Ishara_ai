"""Google Sign-In (OpenID Connect ID tokens, verified on the server).

Flow (Google Identity Services, popup mode):
1. POST /api/auth/google/challenge -> the server makes a one-time nonce, stores
   only its SHA-256 hash (10 minutes) and returns {client_id, nonce}.
2. The browser shows Google's own button, initialised with that nonce. Google
   returns a signed ID token that contains the nonce.
3. POST /api/auth/google {credential} -> the server verifies the token's
   signature against Google's published keys, the issuer, the audience (our
   client ID), expiry, email_verified, and consumes the nonce exactly once.
   Only then does it trust the email/name in the token.

Accounts:
- A user already linked to this Google account (users.google_sub) signs in.
- New email: an account is created, verified (Google verified the address),
  with no password.
- An existing ISHARA account with the same email is NEVER linked
  automatically: the API answers 409 GOOGLE_LINK_REQUIRED with a short-lived
  signed link ticket, and the user must enter that account's password
  (POST /api/auth/google/link) to prove ownership. This blocks account
  takeover through an email address alone.

No client secret is needed or used: ID-token verification only needs the
public client ID. PKCE and redirect URIs apply to the authorization-code
flow, which this popup ID-token flow does not use; the allowed origins are set
in Google Cloud Console (Authorized JavaScript origins).
"""
import hashlib
import os
import secrets
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from main import (
    JWT_ALGORITHM,
    JWT_SECRET_KEY,
    create_access_token,
    get_db,
    password_hash,
    record_system_log,
)
from models import GoogleAuthNonce, User
from rate_limit import rate_limit

router = APIRouter()

GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"]
GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs"
NONCE_MINUTES = 10
LINK_TICKET_MINUTES = 10
LINK_TICKET_AUDIENCE = "ishara-google-link"

_jwks_client = None


def google_client_id() -> str:
    return os.getenv("GOOGLE_CLIENT_ID", "").strip()


def get_jwks_client() -> jwt.PyJWKClient:
    global _jwks_client
    if _jwks_client is None:
        _jwks_client = jwt.PyJWKClient(GOOGLE_JWKS_URL, cache_keys=True, lifespan=3600, timeout=10)
    return _jwks_client


def _naive_utc_now() -> datetime:
    # google_auth_nonces uses TIMESTAMP WITHOUT TIME ZONE; store UTC.
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _sha256(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def _error(code: int, error_code: str, message: str, **extra):
    raise HTTPException(status_code=code, detail={"code": error_code, "message": message, **extra})


def _require_configured() -> str:
    client_id = google_client_id()
    if not client_id:
        _error(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "GOOGLE_NOT_CONFIGURED",
            "Google sign-in isn’t set up on this server yet.",
        )
    return client_id


def verify_google_id_token(credential: str, client_id: str) -> dict:
    """Verify signature, issuer, audience, expiry and required claims."""
    try:
        signing_key = get_jwks_client().get_signing_key_from_jwt(credential)
        claims = jwt.decode(
            credential,
            signing_key.key,
            algorithms=["RS256"],
            audience=client_id,
            issuer=GOOGLE_ISSUERS,
            leeway=30,
            options={"require": ["iss", "aud", "sub", "exp", "iat", "nonce"]},
        )
    except jwt.PyJWKClientConnectionError:
        _error(status.HTTP_503_SERVICE_UNAVAILABLE, "GOOGLE_UNREACHABLE",
               "Couldn’t reach Google to check your sign-in. Please try again.")
    except (jwt.InvalidTokenError, jwt.PyJWKClientError):
        _error(status.HTTP_401_UNAUTHORIZED, "GOOGLE_TOKEN_INVALID",
               "Google sign-in couldn’t be verified. Please try again.")
    if claims.get("email_verified") is not True or not claims.get("email"):
        _error(status.HTTP_403_FORBIDDEN, "GOOGLE_EMAIL_UNVERIFIED",
               "Your Google account’s email address isn’t verified.")
    return claims


def consume_nonce(db: Session, nonce: str) -> bool:
    """Mark the nonce used; True only the first time, while unexpired."""
    now = _naive_utc_now()
    result = db.execute(
        update(GoogleAuthNonce)
        .where(
            GoogleAuthNonce.nonce_hash == _sha256(nonce),
            GoogleAuthNonce.consumed_at.is_(None),
            GoogleAuthNonce.expires_at > now,
        )
        .values(consumed_at=now)
    )
    db.commit()
    return result.rowcount == 1


def _session_response(user: User, message: str) -> dict:
    return {
        "status": "success",
        "message": message,
        "user": {"id": user.id, "full_name": user.full_name, "email": user.email, "role": user.role},
        "access_token": create_access_token(user),
        "token_type": "bearer",
    }


def _check_can_sign_in(user: User):
    if user.status == "pending":
        _error(status.HTTP_403_FORBIDDEN, "ACCOUNT_PENDING", "Your account is pending administrator approval.")
    if user.status == "suspended":
        _error(status.HTTP_403_FORBIDDEN, "ACCOUNT_SUSPENDED",
               "Your account is suspended. Please contact the administrator.")


def _issue_link_ticket(user: User, claims: dict) -> str:
    now = datetime.now(timezone.utc)
    return jwt.encode(
        {
            "aud": LINK_TICKET_AUDIENCE,
            "uid": user.id,
            "google_sub": claims["sub"],
            "email": claims["email"].lower(),
            "iat": now,
            "exp": now + timedelta(minutes=LINK_TICKET_MINUTES),
        },
        JWT_SECRET_KEY,
        algorithm=JWT_ALGORITHM,
    )


class GoogleCredential(BaseModel):
    credential: str = Field(min_length=20, max_length=8192)


class GoogleLinkRequest(BaseModel):
    link_ticket: str = Field(min_length=20, max_length=4096)
    password: str = Field(min_length=1, max_length=128)


@router.get("/api/auth/google/config")
def google_config():
    """Lets the UI hide the Google button when the server isn't configured."""
    return {"enabled": bool(google_client_id())}


@router.post("/api/auth/google/challenge", dependencies=[Depends(rate_limit("google_challenge", 30, 300))])
def google_challenge(db: Session = Depends(get_db)):
    client_id = _require_configured()
    nonce = secrets.token_urlsafe(32)
    db.add(GoogleAuthNonce(
        nonce_hash=_sha256(nonce),
        expires_at=_naive_utc_now() + timedelta(minutes=NONCE_MINUTES),
    ))
    db.commit()
    return {"client_id": client_id, "nonce": nonce, "expires_in": NONCE_MINUTES * 60}


@router.post("/api/auth/google", dependencies=[Depends(rate_limit("google_login", 20, 300))])
def google_sign_in(request: GoogleCredential, db: Session = Depends(get_db)):
    client_id = _require_configured()
    claims = verify_google_id_token(request.credential, client_id)
    if not consume_nonce(db, str(claims["nonce"])):
        _error(status.HTTP_401_UNAUTHORIZED, "GOOGLE_NONCE_INVALID",
               "This Google sign-in has expired or was already used. Please try again.")

    google_sub = str(claims["sub"])
    email = claims["email"].strip().lower()

    linked = db.query(User).filter(User.google_sub == google_sub).first()
    if linked is not None:
        _check_can_sign_in(linked)
        record_system_log(db, "INFO", "Google sign-in", "auth.google",
                          f"User ID {linked.id} signed in with Google.")
        return _session_response(linked, "Signed in with Google.")

    existing = db.query(User).filter(func.lower(User.email) == email).first()
    if existing is not None:
        if existing.google_sub:
            _error(status.HTTP_409_CONFLICT, "GOOGLE_ACCOUNT_MISMATCH",
                   "This ISHARA account is linked to a different Google account.")
        _check_can_sign_in(existing)
        record_system_log(db, "INFO", "Google link required", "auth.google",
                          f"Google sign-in matched existing User ID {existing.id}; password confirmation required.")
        _error(
            status.HTTP_409_CONFLICT,
            "GOOGLE_LINK_REQUIRED",
            "An ISHARA AI account already uses this email. Enter its password once to link Google.",
            link_ticket=_issue_link_ticket(existing, claims),
            email=existing.email,
        )

    name = (claims.get("name") or "").strip() or email.split("@")[0]
    user = User(
        full_name=name[:100] if len(name) >= 2 else "ISHARA user",
        email=email,
        password_hash=None,
        role="user",
        status="active",
        is_verified=True,
        failed_login_attempts=0,
        google_sub=google_sub,
    )
    try:
        db.add(user)
        db.commit()
        db.refresh(user)
    except IntegrityError:
        db.rollback()
        _error(status.HTTP_409_CONFLICT, "GOOGLE_RETRY", "Please try signing in with Google again.")
    record_system_log(db, "INFO", "User signed up with Google", "auth.google",
                      f"User ID {user.id} created with Google sign-in.")
    return _session_response(user, "Account created with Google.")


@router.post("/api/auth/google/link", dependencies=[Depends(rate_limit("google_link", 10, 900))])
def google_link(request: GoogleLinkRequest, db: Session = Depends(get_db)):
    _require_configured()
    try:
        ticket = jwt.decode(
            request.link_ticket,
            JWT_SECRET_KEY,
            algorithms=[JWT_ALGORITHM],
            audience=LINK_TICKET_AUDIENCE,
            options={"require": ["aud", "uid", "google_sub", "email", "exp"]},
        )
    except jwt.InvalidTokenError:
        _error(status.HTTP_400_BAD_REQUEST, "LINK_TICKET_INVALID",
               "This link request has expired. Please continue with Google again.")

    user = db.get(User, int(ticket["uid"]))
    if user is None or user.email.lower() != ticket["email"]:
        _error(status.HTTP_400_BAD_REQUEST, "LINK_TICKET_INVALID",
               "This link request is no longer valid. Please continue with Google again.")
    _check_can_sign_in(user)

    now = datetime.now(timezone.utc)
    locked_until = user.locked_until
    if locked_until is not None and locked_until.tzinfo is None:
        locked_until = locked_until.replace(tzinfo=timezone.utc)
    if locked_until is not None and locked_until > now:
        _error(status.HTTP_423_LOCKED, "ACCOUNT_LOCKED", "Too many failed attempts. Please try again later.")

    if not user.password_hash or not password_hash.verify(request.password, user.password_hash):
        user.failed_login_attempts = (user.failed_login_attempts or 0) + 1
        if user.failed_login_attempts >= 3:
            user.failed_login_attempts = 3
            user.locked_until = now + timedelta(minutes=15)
        db.commit()
        record_system_log(db, "WARN", "Google link failed", "auth.google",
                          f"Wrong password while linking Google to User ID {user.id}.")
        if not user.password_hash:
            _error(status.HTTP_400_BAD_REQUEST, "PASSWORD_NOT_SET",
                   "This account has no password yet. Use “Forgot password” to set one, then link Google.")
        _error(status.HTTP_401_UNAUTHORIZED, "PASSWORD_INCORRECT", "That password isn’t correct.")

    if user.google_sub and user.google_sub != ticket["google_sub"]:
        _error(status.HTTP_409_CONFLICT, "GOOGLE_ACCOUNT_MISMATCH",
               "This ISHARA account is linked to a different Google account.")
    if db.query(User).filter(User.google_sub == ticket["google_sub"], User.id != user.id).first():
        _error(status.HTTP_409_CONFLICT, "GOOGLE_ACCOUNT_IN_USE",
               "This Google account is already linked to another ISHARA account.")

    user.google_sub = ticket["google_sub"]
    user.is_verified = True  # Google verified this same address and the password proved ownership.
    user.failed_login_attempts = 0
    user.locked_until = None
    db.commit()
    record_system_log(db, "INFO", "Google account linked", "auth.google",
                      f"User ID {user.id} linked a Google account after confirming their password.")
    return _session_response(user, "Google is now linked to your account.")
