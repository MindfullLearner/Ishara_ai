import os
import hashlib
import hmac
import html
import logging
import secrets
import smtplib
import socket
import ssl

from email.message import EmailMessage
from email.utils import formatdate, make_msgid

from email_templates import build_email
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from rate_limit import rate_limit
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode, urlparse

import jwt
from dotenv import load_dotenv
from fastapi import (
    Depends,
    FastAPI,
    HTTPException,
    Query,
    Response,
    UploadFile,
    File,
    status,
)
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pwdlib import PasswordHash
from sqlalchemy import func, text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session
from pathlib import Path
from uuid import uuid4
from database import SessionLocal, engine
from models import (
    User,
    SystemLog,
    PSLDictionary,
    KnowledgeArticle,
    ProcessingActivity,
    VideoSubmission,
    Base,
)
from schemas import (
    SignupRequest,
    LoginRequest,
    ForgotPasswordRequest,
    ResetPasswordRequest,
    VerifyEmailRequest,
    ResendVerificationRequest,
    UserResponse,
    AdminUserResponse,
    AdminUserUpdate,
    AdminUserStatusUpdate,
    AdminUserCreate,
    ProfileUpdateRequest,
    ChangePasswordRequest,
    SystemLogResponse,
    PSLDictionaryCreate,
    PSLDictionaryUpdate,
    PSLDictionaryResponse,
    KnowledgeArticleCreate,
    KnowledgeArticleUpdate,
    KnowledgeArticleResponse,
    ProcessingActivityCreate,
    ProcessingActivityUpdate,
    ProcessingActivityResponse,
)


# Always read backend/.env, whatever folder the server is started from.
load_dotenv(Path(__file__).resolve().parent / ".env")

JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY")

if not JWT_SECRET_KEY:
    raise RuntimeError("JWT_SECRET_KEY is missing. Check your .env file.")

JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 30

SMTP_EMAIL = os.getenv("SMTP_EMAIL")
SMTP_APP_PASSWORD = os.getenv("SMTP_APP_PASSWORD")
SMTP_SERVER = os.getenv("SMTP_SERVER", "smtp.gmail.com")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
APP_ENV = os.getenv("APP_ENV", "development").strip().lower()
IS_PRODUCTION = APP_ENV == "production"
FRONTEND_URL = os.getenv("FRONTEND_URL", "" if IS_PRODUCTION else "http://localhost:3000").strip()


def _check_production_settings():
    """Refuse to start in production with settings that would break or weaken it."""
    if not IS_PRODUCTION:
        return
    problems = []
    host = urlparse(FRONTEND_URL).hostname or ""
    if not FRONTEND_URL.startswith("https://") or host in {"localhost", "127.0.0.1", "::1"} or host.endswith(".localhost"):
        problems.append("FRONTEND_URL must be the public https:// address of the site (no localhost).")
    if len(JWT_SECRET_KEY) < 32:
        problems.append("JWT_SECRET_KEY must be at least 32 random characters.")
    if any("localhost" in origin or "127.0.0.1" in origin for origin in CORS_ORIGINS):
        problems.append("CORS_ORIGINS must list only the public site origin(s).")
    if problems:
        raise RuntimeError("Unsafe production settings: " + " ".join(problems))
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000,"
        "http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
]

_check_production_settings()

password_hash = PasswordHash.recommended()
security = HTTPBearer(auto_error=False)

app = FastAPI(
    title="ISHARA AI API",
    description="Backend API for the ISHARA AI project",
    version="0.2.0",
    docs_url=None if IS_PRODUCTION else "/docs",
    redoc_url=None if IS_PRODUCTION else "/redoc",
    openapi_url=None if IS_PRODUCTION else "/openapi.json",
)


@app.exception_handler(RequestValidationError)
async def validation_error_handler(request, exc: RequestValidationError):
    """Same 422 shape as FastAPI, but never echo submitted values (passwords!) back."""
    safe = [
        {"type": err.get("type"), "loc": list(err.get("loc", [])), "msg": err.get("msg")}
        for err in exc.errors()
    ]
    return JSONResponse(status_code=422, content={"detail": safe})


@app.middleware("http")
async def security_headers(request, call_next):
    response = await call_next(request)
    headers = response.headers
    headers.setdefault("X-Content-Type-Options", "nosniff")
    headers.setdefault("X-Frame-Options", "DENY")
    headers.setdefault("Referrer-Policy", "no-referrer")
    headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
    headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    if request.url.path.startswith("/api/"):
        headers.setdefault("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
    if request.url.path.startswith("/api/auth"):
        headers["Cache-Control"] = "no-store"
    if IS_PRODUCTION:
        headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    return response
# ==========================================
# MEDIA UPLOAD CONFIGURATION
# ==========================================

BASE_DIR = Path(__file__).resolve().parent

UPLOAD_DIR = BASE_DIR / "uploads"
VIDEO_DIR = UPLOAD_DIR / "videos"
IMAGE_DIR = UPLOAD_DIR / "images"

VIDEO_DIR.mkdir(parents=True, exist_ok=True)
IMAGE_DIR.mkdir(parents=True, exist_ok=True)
# Creating missing tables at startup is opt-in, so connecting to an existing
# database never changes its schema by surprise. Set AUTO_CREATE_TABLES=true
# (only for a new, empty database) to create the tables from models.py.
if os.getenv("AUTO_CREATE_TABLES", "").strip().lower() in {"1", "true", "yes"}:
    Base.metadata.create_all(bind=engine)

# Serve uploaded media files
app.mount(
    "/uploads",
    StaticFiles(directory=str(UPLOAD_DIR)),
    name="uploads",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def record_system_log(
    db: Session,
    severity: str,
    event: str,
    source: str,
    details: str,
    request_id: str | None = None,
):
    """Save a system event without interrupting the main application."""
    try:
        log = SystemLog(
            severity=severity,
            event=event,
            source=source,
            request_id=request_id,
            details=details,
        )

        db.add(log)
        db.commit()

    except SQLAlchemyError:
        db.rollback()
        # Logging failure should not interrupt the main application.

ACCESS_TOKEN_AUDIENCE = "ishara-api"


def token_version(user: User) -> str:
    """Changes whenever the password changes, so older sessions stop working."""
    material = f"{user.id}:{user.password_hash or 'no-password'}"
    return hashlib.sha256(material.encode()).hexdigest()[:16]


def create_access_token(user: User) -> str:
    now = datetime.now(timezone.utc)

    payload = {
        "sub": str(user.id),
        "aud": ACCESS_TOKEN_AUDIENCE,
        "pwv": token_version(user),
        "iat": now,
        "exp": now + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES),
    }

    return jwt.encode(
        payload,
        JWT_SECRET_KEY,
        algorithm=JWT_ALGORITHM,
    )


def generate_secure_token():
    token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    return token, token_hash


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


SMTP_TIMEOUT_SECONDS = 20
VERIFICATION_TOKEN_HOURS = 24
PENDING_EMAIL_TOKEN_HOURS = 24
RESEND_COOLDOWN_SECONDS = 60

email_logger = logging.getLogger("ishara.email")
if not email_logger.handlers:
    _email_handler = logging.StreamHandler()
    _email_handler.setFormatter(logging.Formatter("%(levelname)s:     [email] %(message)s"))
    email_logger.addHandler(_email_handler)
    email_logger.setLevel(logging.INFO)
    email_logger.propagate = False


def mask_address(address: str) -> str:
    """j***@example.com — enough to spot a typo in the domain, never the full address."""
    local, _, domain = (address or "").partition("@")
    return f"{local[:1]}***@{domain}" if domain else "***"


class EmailDeliveryError(RuntimeError):
    """An email could not be sent.

    The message and the list of settings never contain configuration values,
    only the names of the .env settings that are worth checking.
    """

    def __init__(self, reason: str, settings_to_check: list[str]):
        super().__init__(reason)
        self.reason = reason
        self.settings_to_check = settings_to_check

    def describe(self) -> str:
        names = ", ".join(self.settings_to_check) or "SMTP settings"
        return f"{self.reason} Check these .env settings: {names}."


def send_email(
    recipient: str,
    subject: str,
    text_body: str,
    html_body: str | None = None,
):
    missing = [
        name
        for name, value in (
            ("SMTP_EMAIL", SMTP_EMAIL),
            ("SMTP_APP_PASSWORD", SMTP_APP_PASSWORD),
        )
        if not value
    ]
    if missing:
        raise EmailDeliveryError("SMTP settings are missing.", missing)

    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = f"ISHARA AI <{SMTP_EMAIL}>"
    message["To"] = recipient
    message["Date"] = formatdate(localtime=False)
    message["Message-ID"] = make_msgid(domain=SMTP_EMAIL.split("@")[-1])
    message["Auto-Submitted"] = "auto-generated"
    message.set_content(text_body)
    if html_body:
        message.add_alternative(html_body, subtype="html")

    target = mask_address(recipient)
    email_logger.info("Sending '%s' to %s via %s:%s", subject, target, SMTP_SERVER, SMTP_PORT)
    try:
        if SMTP_PORT == 465:
            server = smtplib.SMTP_SSL(
                SMTP_SERVER,
                SMTP_PORT,
                timeout=SMTP_TIMEOUT_SECONDS,
                context=ssl.create_default_context(),
            )
        else:
            server = smtplib.SMTP(
                SMTP_SERVER,
                SMTP_PORT,
                timeout=SMTP_TIMEOUT_SECONDS,
            )

        with server:
            if SMTP_PORT != 465:
                server.starttls(context=ssl.create_default_context())
            server.login(SMTP_EMAIL, SMTP_APP_PASSWORD.replace(" ", ""))
            email_logger.info("SMTP sign-in OK; handing the message to the server")
            refused = server.send_message(message)
            if refused:
                raise smtplib.SMTPRecipientsRefused(refused)
        email_logger.info(
            "Accepted by %s for %s. The recipient's mail server can still bounce it "
            "(e.g. 550 5.1.1 address does not exist); bounces arrive in the %s inbox.",
            SMTP_SERVER, target, "SMTP_EMAIL",
        )

    except smtplib.SMTPAuthenticationError as error:
        email_logger.error("SMTP sign-in rejected: %s", error.smtp_code)
        raise EmailDeliveryError(
            "The email server rejected the sign-in (wrong address or app password).",
            ["SMTP_EMAIL", "SMTP_APP_PASSWORD"],
        ) from None
    except smtplib.SMTPRecipientsRefused:
        email_logger.error("Server refused recipient %s", target)
        raise EmailDeliveryError(
            "The email server refused the recipient address.",
            [],
        ) from None
    except (socket.gaierror, smtplib.SMTPConnectError, ConnectionRefusedError):
        raise EmailDeliveryError(
            "Could not reach the email server.",
            ["SMTP_SERVER", "SMTP_PORT"],
        ) from None
    except (TimeoutError, socket.timeout):
        raise EmailDeliveryError(
            "The email server did not respond in time.",
            ["SMTP_SERVER", "SMTP_PORT"],
        ) from None
    except ssl.SSLError:
        raise EmailDeliveryError(
            "A secure connection to the email server failed.",
            ["SMTP_PORT", "SMTP_SERVER"],
        ) from None
    except (smtplib.SMTPException, OSError) as error:
        email_logger.error("SMTP error: %s", type(error).__name__)
        raise EmailDeliveryError(
            "The email server returned an error.",
            ["SMTP_SERVER", "SMTP_PORT", "SMTP_EMAIL"],
        ) from None


def frontend_link(path: str, token: str) -> str:
    return f"{FRONTEND_URL.rstrip('/')}{path}?{urlencode({'token': token})}"


def send_verification_email(user: User, token: str):
    text_body, html_body = build_email(
        name=user.full_name,
        eyebrow="Verify your email",
        heading="Confirm your email to activate your account",
        intro=(
            "Thanks for joining ISHARA AI. Confirm that this address belongs to you "
            "and your account will be ready to use."
        ),
        button_label="Verify my email",
        link=frontend_link("/verify-email", token),
        expiry_note=f"This link expires in {VERIFICATION_TOKEN_HOURS} hours and works once.",
        steps=[
            "Select “Verify my email” above.",
            "Your browser opens ISHARA AI and confirms your address.",
            "Sign in with the email and password you chose.",
        ],
        security_note=(
            "Didn’t create an ISHARA AI account? You can ignore this email; "
            "no account will be activated."
        ),
        preheader="Confirm your email address to activate your ISHARA AI account.",
    )
    send_email(user.email, "Verify your email for ISHARA AI", text_body, html_body)


def send_email_change_confirmation(user: User, new_email: str, token: str):
    text_body, html_body = build_email(
        name=user.full_name,
        eyebrow="Confirm new email",
        heading="Confirm your new email address",
        intro=(
            "You asked to use this address for your ISHARA AI account. "
            "Your current email keeps working until you confirm."
        ),
        button_label="Confirm new email",
        link=frontend_link("/verify-email", token),
        expiry_note=f"This link expires in {PENDING_EMAIL_TOKEN_HOURS} hours and works once.",
        security_note=(
            "Didn’t request this change? Ignore this email and your account "
            "will stay as it is."
        ),
        preheader="Confirm the new email address for your ISHARA AI account.",
    )
    send_email(new_email, "Confirm your new ISHARA AI email address", text_body, html_body)


def send_password_reset_email(user: User, token: str):
    text_body, html_body = build_email(
        name=user.full_name,
        eyebrow="Password reset",
        heading="Reset your password",
        intro=(
            "We received a request to reset the password for your ISHARA AI account. "
            "Choose a new password using the button below."
        ),
        button_label="Choose a new password",
        link=frontend_link("/reset-password", token),
        expiry_note="This link expires in 30 minutes and works once.",
        security_note=(
            "Didn’t request this? You can safely ignore this email; your password "
            "won’t change. If you keep receiving these emails, consider changing "
            "your password after signing in."
        ),
        preheader="Use this link within 30 minutes to choose a new ISHARA AI password.",
    )
    send_email(user.email, "Reset your ISHARA AI password", text_body, html_body)


def send_admin_invitation_email(user: User, token: str):
    text_body, html_body = build_email(
        name=user.full_name,
        eyebrow="Invitation",
        heading="You’re invited to ISHARA AI",
        intro=(
            "An administrator created an ISHARA AI account for you. "
            "Set your password to get started."
        ),
        button_label="Set my password",
        link=frontend_link("/reset-password", token),
        expiry_note="This invitation link expires in 24 hours and works once.",
        security_note="Weren’t expecting this invitation? You can ignore this email.",
        preheader="Set your password to start using ISHARA AI.",
    )
    send_email(user.email, "Your ISHARA AI account invitation", text_body, html_body)


def deliver_email(db: Session, source: str, send, *args) -> bool:
    """Send an email; on failure log which .env settings to check and return False."""
    try:
        send(*args)
        return True
    except EmailDeliveryError as error:
        email_logger.error("Email delivery failed (%s): %s", source, error.describe())
        record_system_log(
            db=db,
            severity="ERROR",
            event="Email delivery failed",
            source=source,
            details=error.describe(),
        )
        return False
    except Exception:
        email_logger.exception("Unexpected email error (%s).", source)
        record_system_log(
            db=db,
            severity="ERROR",
            event="Email delivery failed",
            source=source,
            details="Unexpected error while sending email. Check SMTP_SERVER and SMTP_PORT.",
        )
        return False


def as_utc(value: datetime | None) -> datetime | None:
    if value is not None and value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def issue_verification_token(user: User) -> str:
    token, token_hash = generate_secure_token()
    user.verification_token_hash = token_hash
    user.verification_token_expires = datetime.now(timezone.utc) + timedelta(
        hours=VERIFICATION_TOKEN_HOURS
    )
    return token


def sent_recently(expires: datetime | None, lifetime_hours: int) -> bool:
    """True when a link with this expiry was issued less than the cooldown ago."""
    expires = as_utc(expires)
    if expires is None:
        return False
    issued_at = expires - timedelta(hours=lifetime_hours)
    return datetime.now(timezone.utc) - issued_at < timedelta(
        seconds=RESEND_COOLDOWN_SECONDS
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
    db: Session = Depends(get_db),
):
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        payload = jwt.decode(
            credentials.credentials,
            JWT_SECRET_KEY,
            algorithms=[JWT_ALGORITHM],
            audience=ACCESS_TOKEN_AUDIENCE,
            options={"require": ["exp", "iat", "sub", "aud", "pwv"]},
        )

        user_id = int(payload.get("sub"))

    except (jwt.InvalidTokenError, TypeError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = db.query(User).filter(User.id == user_id).first()

    if user is None or not hmac.compare_digest(str(payload.get("pwv")), token_version(user)):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your session has ended. Please sign in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if user.status != "active":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account is not active.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_verified:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email verification required.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return user


def require_admin(user: User = Depends(get_current_user)) -> User:
    """Authorize from the active database user, never a client JWT role claim."""
    if user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator access required.",
        )
    return user


def assert_not_last_active_administrator(db: Session, user: User) -> User:
    """Serialize changes to active admins and protect the last one."""
    if user.role != "admin" or user.status != "active":
        return user

    active_admins = (
        db.query(User)
        .filter(User.role == "admin", User.status == "active")
        .order_by(User.id)
        .with_for_update()
        .populate_existing()
        .all()
    )
    locked_user = next(
        (admin for admin in active_admins if admin.id == user.id),
        None,
    )
    if locked_user is None:
        return user
    if len(active_admins) <= 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "The last active administrator cannot be demoted, suspended, "
                "or deleted."
            ),
        )
    return locked_user



def media_signature_matches(extension: str, header: bytes) -> bool:
    """Check the real file signature of an admin PSL media upload."""
    if extension in {".jpg", ".jpeg"}:
        return header[:3] == b"\xff\xd8\xff"
    if extension == ".png":
        return header[:8] == b"\x89\x50\x4e\x47\x0d\x0a\x1a\x0a"
    if extension == ".webp":
        return header[:4] == b"RIFF" and header[8:12] == b"WEBP"
    if extension in {".mp4", ".mov"}:
        return len(header) >= 12 and header[4:8] in {b"ftyp", b"moov", b"mdat", b"wide", b"free", b"skip"}
    if extension == ".webm":
        return header[:4] == b"\x1a\x45\xdf\xa3"
    return False


def is_token_expired(expiry):
    if expiry is None:
        return True

    if expiry.tzinfo is None:
        expiry = expiry.replace(tzinfo=timezone.utc)

    return expiry <= datetime.now(timezone.utc)


@app.get("/")
def home():
    return {
        "project": "ISHARA AI",
        "message": "Backend is running!",
        "status": "success",
    }


@app.get("/api/health")
def health_check():
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))

        return {
            "status": "healthy",
            "database": "connected",
        }

    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database connection is unavailable.",
        )


@app.post("/api/auth/signup", status_code=status.HTTP_201_CREATED, dependencies=[Depends(rate_limit("signup", 5, 600))])
def signup(
    request: SignupRequest,
    response: Response,
    db: Session = Depends(get_db),
):
    email = str(request.email).lower()
    existing_user = (
        db.query(User)
        .filter(func.lower(User.email) == email)
        .first()
    )

    if existing_user is not None:
        can_resend = (
            not existing_user.is_verified
            and existing_user.password_hash is not None
            and existing_user.status == "active"
        )
        if not can_resend:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    "This email is already registered. Sign in, or use "
                    "“Forgot password” if you can’t remember your password."
                ),
            )

        # Registered but never verified: send a fresh link instead of a dead end.
        response.status_code = status.HTTP_200_OK
        email_sent = False
        if not sent_recently(
            existing_user.verification_token_expires, VERIFICATION_TOKEN_HOURS
        ):
            token = issue_verification_token(existing_user)
            db.commit()
            email_sent = deliver_email(
                db, "auth.signup.resend", send_verification_email, existing_user, token
            )
        return {
            "status": "pending_verification",
            "email": existing_user.email,
            "email_sent": email_sent,
            "message": (
                "This email is already registered but not verified yet. "
                + (
                    "We’ve sent a new verification link."
                    if email_sent
                    else "Use “Resend verification email” to get a new link."
                )
            ),
        }

    new_user = User(
        full_name=request.full_name,
        email=email,
        password_hash=password_hash.hash(request.password),
        role="user",
        status="active",
        is_verified=False,
        failed_login_attempts=0,
    )
    token = issue_verification_token(new_user)

    try:
        db.add(new_user)
        db.commit()
        db.refresh(new_user)

    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This email is already registered.",
        )

    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to create your account.",
        )

    email_sent = deliver_email(
        db, "auth.signup", send_verification_email, new_user, token
    )

    record_system_log(
        db=db,
        severity="INFO",
        event="User signed up",
        source="auth.signup",
        details=f"User ID {new_user.id} registered (verification email sent: {email_sent}).",
    )

    return {
        "status": "success",
        "email": new_user.email,
        "email_sent": email_sent,
        "message": (
            "Account created. Please check your email to verify your account."
            if email_sent
            else (
                "Account created, but we couldn’t send the verification email "
                "right now. Use “Resend verification email” to try again."
            )
        ),
    }


@app.post("/api/auth/resend-verification", dependencies=[Depends(rate_limit("resend_verification", 5, 900))])
def resend_verification(
    request: ResendVerificationRequest,
    db: Session = Depends(get_db),
):
    generic_response = {
        "status": "success",
        "message": (
            "If this email belongs to an account that still needs verification, "
            "a new link is on its way. Check your inbox and spam folder."
        ),
    }

    user = (
        db.query(User)
        .filter(func.lower(User.email) == str(request.email).lower())
        .first()
    )

    if (
        user is None
        or user.is_verified
        or user.password_hash is None
        or user.status != "active"
    ):
        return generic_response

    if sent_recently(user.verification_token_expires, VERIFICATION_TOKEN_HOURS):
        return generic_response

    token = issue_verification_token(user)
    db.commit()

    if not deliver_email(
        db, "auth.resend_verification", send_verification_email, user, token
    ):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="We couldn’t send the email right now. Please try again in a few minutes.",
        )

    return generic_response


@app.post("/api/auth/verify-email", dependencies=[Depends(rate_limit("verify_email", 20, 600))])
def verify_email(
    request: VerifyEmailRequest,
    db: Session = Depends(get_db),
):
    token_hash = hash_token(request.token)

    # 1) Account verification link
    user = (
        db.query(User)
        .filter(User.verification_token_hash == token_hash)
        .first()
    )
    if user is not None:
        if is_token_expired(user.verification_token_expires):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "This verification link has expired. Request a new one "
                    "from the sign-in page."
                ),
            )

        user.is_verified = True
        user.verification_token_hash = None
        user.verification_token_expires = None
        db.commit()

        record_system_log(
            db=db,
            severity="INFO",
            event="Email verified",
            source="auth.verify_email",
            details=f"User ID {user.id} verified their email address.",
        )
        return {
            "status": "success",
            "type": "account",
            "message": "Email verified successfully. You can now sign in.",
        }

    # 2) Email-change confirmation link
    user = (
        db.query(User)
        .filter(User.pending_email_token_hash == token_hash)
        .first()
    )
    if user is not None and user.pending_email:
        if is_token_expired(user.pending_email_token_expires):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "This confirmation link has expired. Request a new one "
                    "from your profile page."
                ),
            )

        new_email = user.pending_email.lower()
        taken = (
            db.query(User)
            .filter(func.lower(User.email) == new_email, User.id != user.id)
            .first()
        )
        if taken is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This email address is already in use by another account.",
            )

        user.email = new_email
        user.is_verified = True
        user.pending_email = None
        user.pending_email_token_hash = None
        user.pending_email_token_expires = None

        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This email address is already in use by another account.",
            )

        record_system_log(
            db=db,
            severity="INFO",
            event="Email address changed",
            source="auth.verify_email",
            details=f"User ID {user.id} confirmed a new email address.",
        )
        return {
            "status": "success",
            "type": "email_change",
            "message": "Your new email address is confirmed. Use it the next time you sign in.",
        }

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="This link is invalid or has already been used.",
    )


@app.post("/api/auth/login", dependencies=[Depends(rate_limit("login", 10, 300))])
def login(
    request: LoginRequest,
    db: Session = Depends(get_db),
):
    user = (
        db.query(User)
        .filter(func.lower(User.email) == str(request.email).lower())
        .first()
    )

    invalid_credentials = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid email or password.",
    )

    if user is None:
        raise invalid_credentials

    now = datetime.now(timezone.utc)

    if user.locked_until is not None:
        locked_until = user.locked_until

        if locked_until.tzinfo is None:
            locked_until = locked_until.replace(tzinfo=timezone.utc)

        if locked_until > now:
            raise HTTPException(
                status_code=status.HTTP_423_LOCKED,
                detail="Too many failed attempts. Please try again later.",
            )

        user.locked_until = None
        user.failed_login_attempts = 0
        db.commit()

    if user.password_hash is None or not password_hash.verify(
        request.password, user.password_hash
    ):
        user.failed_login_attempts += 1

        if user.failed_login_attempts >= 3:
            user.failed_login_attempts = 3
            user.locked_until = now + timedelta(minutes=15)

        db.commit()

        record_system_log(
            db=db,
            severity="WARN",
            event="Failed login attempt",
            source="auth.login",
            details=f"Failed login attempt for User ID {user.id}.",
        )

        if user.locked_until is not None:
            raise HTTPException(
                status_code=status.HTTP_423_LOCKED,
                detail="Too many failed attempts. Please try again in 15 minutes.",
            )

        raise invalid_credentials

    if user.status == "pending":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account is pending administrator approval.",
        )

    if user.status == "suspended":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account is suspended. Please contact the administrator.",
        )

    if not user.is_verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Please verify your email before signing in.",
        )

    user.failed_login_attempts = 0
    user.locked_until = None
    db.commit()

    record_system_log(
        db=db,
        severity="INFO",
        event="User login successful",
        source="auth.login",
        details=f"User ID {user.id} logged in successfully.",
    )

    access_token = create_access_token(user)

    return {
        "status": "success",
        "message": "Login successful.",
        "user": {
            "id": user.id,
            "full_name": user.full_name,
            "email": user.email,
            "role": user.role,
        },
        "access_token": access_token,
        "token_type": "bearer",
    }


@app.post("/api/auth/forgot-password", dependencies=[Depends(rate_limit("forgot_password", 5, 900))])
def forgot_password(
    request: ForgotPasswordRequest,
    db: Session = Depends(get_db),
):
    generic_response = {
        "status": "success",
        "message": "If an account exists with this email, a password reset link will be sent.",
    }

    user = (
        db.query(User)
        .filter(func.lower(User.email) == str(request.email).lower())
        .first()
    )

    if user is None:
        record_system_log(
            db=db,
            severity="INFO",
            event="Password reset requested",
            source="auth.forgot_password",
            details="No account matches the submitted address; no email sent.",
        )
        return generic_response

    if not user.is_verified and user.password_hash is not None:
        # The account was never verified, so a reset link would not help:
        # send a fresh verification link instead (same reply, no enumeration).
        if sent_recently(user.verification_token_expires, VERIFICATION_TOKEN_HOURS):
            record_system_log(
                db=db,
                severity="INFO",
                event="Password reset requested",
                source="auth.forgot_password",
                details=f"User ID {user.id} is not verified; a verification email was sent moments ago, so none was resent.",
            )
            return generic_response
        token = issue_verification_token(user)
        db.commit()
        if not deliver_email(
            db, "auth.forgot_password.verify", send_verification_email, user, token
        ):
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Unable to send the email right now. Please try again in a few minutes.",
            )
        record_system_log(
            db=db,
            severity="INFO",
            event="Verification email sent",
            source="auth.forgot_password",
            details=f"User ID {user.id} is not verified yet; sent a new verification link instead of a reset link.",
        )
        return generic_response

    token, token_hash = generate_secure_token()

    user.reset_token_hash = token_hash
    user.reset_token_expires = (
        datetime.now(timezone.utc) + timedelta(minutes=30)
    )

    db.commit()

    if not deliver_email(
        db, "auth.forgot_password", send_password_reset_email, user, token
    ):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to send the password reset email right now. Please try again in a few minutes.",
        )

    record_system_log(
        db=db,
        severity="INFO",
        event="Password reset email sent",
        source="auth.forgot_password",
        details=f"Password reset link sent to User ID {user.id}.",
    )
    return generic_response


@app.post("/api/auth/reset-password", dependencies=[Depends(rate_limit("reset_password", 10, 900))])
def reset_password(
    request: ResetPasswordRequest,
    db: Session = Depends(get_db),
):
    token_hash = hash_token(request.token)

    user = (
        db.query(User)
        .filter(User.reset_token_hash == token_hash)
        .first()
    )

    if user is None or is_token_expired(user.reset_token_expires):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset link.",
        )

    user.password_hash = password_hash.hash(request.new_password)
    user.is_verified = True
    user.reset_token_hash = None
    user.reset_token_expires = None
    user.failed_login_attempts = 0
    user.locked_until = None

    db.commit()

    return {
        "status": "success",
        "message": "Password reset successfully. You can now sign in.",
    }


@app.get("/api/auth/me", response_model=UserResponse)
def get_me(
    user: User = Depends(get_current_user),
):
    return user

@app.put("/api/auth/me", response_model=UserResponse)
def update_my_profile(
    request: ProfileUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    new_email = str(request.email).lower()
    user.full_name = request.full_name

    wants_new_email = (
        new_email != user.email.lower()
        and new_email != (user.pending_email or "").lower()
    )

    if new_email == user.email.lower():
        # Typing the current email again cancels any pending change.
        user.pending_email = None
        user.pending_email_token_hash = None
        user.pending_email_token_expires = None

    token = None
    if wants_new_email:
        duplicate_email = (
            db.query(User)
            .filter(func.lower(User.email) == new_email, User.id != user.id)
            .first()
        )
        if duplicate_email:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This email address is already in use.",
            )

        token, token_hash = generate_secure_token()
        user.pending_email = new_email
        user.pending_email_token_hash = token_hash
        user.pending_email_token_expires = datetime.now(timezone.utc) + timedelta(
            hours=PENDING_EMAIL_TOKEN_HOURS
        )

    try:
        db.commit()
        db.refresh(user)
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to update your profile.",
        )

    if token is not None and not deliver_email(
        db,
        "auth.profile.email_change",
        send_email_change_confirmation,
        user,
        new_email,
        token,
    ):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Your changes were saved and the new email is pending, but we "
                "couldn’t send the confirmation email. Use “Resend” to try again."
            ),
        )

    return user


@app.post("/api/auth/me/pending-email/resend", dependencies=[Depends(rate_limit("pending_email_resend", 5, 900))])
def resend_pending_email_confirmation(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not user.pending_email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="There is no pending email change to confirm.",
        )

    if sent_recently(user.pending_email_token_expires, PENDING_EMAIL_TOKEN_HOURS):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="A confirmation email was sent a moment ago. Please wait a minute before trying again.",
        )

    token, token_hash = generate_secure_token()
    user.pending_email_token_hash = token_hash
    user.pending_email_token_expires = datetime.now(timezone.utc) + timedelta(
        hours=PENDING_EMAIL_TOKEN_HOURS
    )
    db.commit()

    if not deliver_email(
        db,
        "auth.profile.email_change_resend",
        send_email_change_confirmation,
        user,
        user.pending_email,
        token,
    ):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="We couldn’t send the email right now. Please try again in a few minutes.",
        )

    return {
        "status": "success",
        "message": f"A new confirmation link was sent to {user.pending_email}.",
    }


@app.post("/api/admin/users/{user_id}/pending-email/resend")
def admin_resend_pending_email_confirmation(
    user_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Admin resends a user's pending email-change confirmation.

    Same rules as the self-service endpoint: the link goes only to the
    pending address, the old token is replaced, and resends are rate-limited.
    """
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )

    if not user.pending_email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This user has no pending email change to confirm.",
        )

    if sent_recently(user.pending_email_token_expires, PENDING_EMAIL_TOKEN_HOURS):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="A confirmation email was sent a moment ago. Please wait a minute before trying again.",
        )

    token, token_hash = generate_secure_token()
    user.pending_email_token_hash = token_hash
    user.pending_email_token_expires = datetime.now(timezone.utc) + timedelta(
        hours=PENDING_EMAIL_TOKEN_HOURS
    )
    db.commit()

    if not deliver_email(
        db,
        "admin.users.email_change_resend",
        send_email_change_confirmation,
        user,
        user.pending_email,
        token,
    ):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="We couldn’t send the email right now. Please try again in a few minutes.",
        )

    record_system_log(
        db=db,
        severity="INFO",
        event="Pending email confirmation resent",
        source="admin.users.pending_email",
        details=f"Admin ID {admin.id} resent the email-change confirmation for User ID {user.id}.",
    )

    return {
        "status": "success",
        "message": f"A new confirmation link was sent to {user.pending_email}.",
    }


@app.delete("/api/auth/me/pending-email", response_model=UserResponse)
def cancel_pending_email_change(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user.pending_email = None
    user.pending_email_token_hash = None
    user.pending_email_token_expires = None
    db.commit()
    db.refresh(user)
    return user


@app.patch("/api/auth/me/password", dependencies=[Depends(rate_limit("change_password", 10, 900))])
def change_my_password(
    request: ChangePasswordRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Google-only accounts have no ISHARA password yet (password_hash is NULL).
    # They may set their first one from a signed-in session without a current
    # password. Accounts that already have a password must always prove it.
    first_password = not user.password_hash

    if first_password:
        if not user.is_verified:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Verify your email address before setting a password.",
            )
    else:
        if not request.current_password:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Enter your current password.",
            )

        if not password_hash.verify(
            request.current_password,
            user.password_hash,
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password is incorrect.",
            )

        if password_hash.verify(
            request.new_password,
            user.password_hash,
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="New password must be different from your current password.",
            )

    user.password_hash = password_hash.hash(request.new_password)

    try:
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to change your password.",
        )

    if first_password:
        record_system_log(
            db=db,
            severity="INFO",
            event="Password set",
            source="auth.change_password",
            details=f"User ID {user.id} set their first ISHARA password; other sessions were signed out.",
        )
        message = (
            "Password set. You can now sign in with Google or with your email and password. "
            "Other signed-in sessions have been signed out."
        )
    else:
        record_system_log(
            db=db,
            severity="INFO",
            event="Password changed",
            source="auth.change_password",
            details=f"User ID {user.id} changed their password; other sessions were signed out.",
        )
        message = "Password changed successfully. Other signed-in sessions have been signed out."

    return {
        "status": "success",
        "message": message,
        "access_token": create_access_token(user),
        "token_type": "bearer",
    }

@app.get("/api/admin/test")
def admin_access_test(
    admin: User = Depends(require_admin),
):
    return {"status": "success", "message": "Admin access verified."}


@app.get("/api/admin/users", response_model=list[AdminUserResponse])
def list_users(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return db.query(User).order_by(User.created_at.desc(), User.id.desc()).all()

@app.post(
    "/api/admin/users",
    response_model=AdminUserResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_admin_user(
    request: AdminUserCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    # Check whether the email is already registered.
    existing_user = (
        db.query(User)
        .filter(func.lower(User.email) == str(request.email).lower())
        .first()
    )

    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This email address is already registered.",
        )

    # Generate a secure password-setup token.
    token, token_hash = generate_secure_token()

    new_user = User(
        full_name=request.full_name,
        email=str(request.email).lower(),
        password_hash=None,
        role=request.role,
        status=request.status,
        is_verified=False,
        failed_login_attempts=0,
        reset_token_hash=token_hash,
        reset_token_expires=(
            datetime.now(timezone.utc) + timedelta(hours=24)
        ),
    )

    try:
        db.add(new_user)
        db.flush()

        # Send the invitation before committing the new account.
        send_admin_invitation_email(new_user, token)

        db.commit()
        db.refresh(new_user)

    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This email address is already registered.",
        )

    except Exception as error:
        db.rollback()
        print("ADMIN CREATE USER ERROR:", repr(error))

        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to create the user or send the invitation email. Please try again.",
        )

    # Record the successful invitation.
    record_system_log(
        db=db,
        severity="INFO",
        event="User invitation sent",
        source="admin.users.create",
        details=(
            f"Admin ID {admin.id} invited User ID {new_user.id}."
        ),
    )

    return new_user

@app.get("/api/admin/users/{user_id}", response_model=AdminUserResponse)
def get_admin_user(
    user_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )
    return user


@app.put("/api/admin/users/{user_id}", response_model=AdminUserResponse)
def update_admin_user(
    user_id: int,
    request: AdminUserUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )

    if user.id == admin.id and (
        request.role != "admin" or request.status != "active"
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot remove admin access or suspend your own account.",
        )

    removes_active_admin_access = (
        user.role == "admin"
        and user.status == "active"
        and (request.role != "admin" or request.status != "active")
    )
    if removes_active_admin_access:
        user = assert_not_last_active_administrator(db, user)

    duplicate_email = (
        db.query(User)
        .filter(
            func.lower(User.email) == str(request.email).lower(),
            User.id != user_id,
        )
        .first()
    )
    if duplicate_email is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="That email address is already in use.",
        )

    user.full_name = request.full_name
    user.email = str(request.email).lower()
    user.role = request.role
    user.status = request.status

    try:
        db.commit()
        db.refresh(user)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The user update conflicts with existing data.",
        )
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to update user.",
        )

    record_system_log(
        db=db,
        severity="INFO",
        event="User details updated",
        source="admin.users.update",
        details=f"Admin ID {admin.id} updated User ID {user.id}.",
    )

    return user



@app.patch(
    "/api/admin/users/{user_id}/status",
    response_model=AdminUserResponse,
)
def update_admin_user_status(
    user_id: int,
    request: AdminUserStatusUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )

    if user.id == admin.id and request.status != "active":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot suspend your own account.",
        )

    if (
        user.role == "admin"
        and user.status == "active"
        and request.status != "active"
    ):
        user = assert_not_last_active_administrator(db, user)

    # Save the previous status before changing it.
    old_status = user.status
    user.status = request.status

    try:
        db.commit()
        db.refresh(user)
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to update account status.",
        )

    if old_status != user.status:
        record_system_log(
            db=db,
            severity="WARN",
            event="User account status changed",
            source="admin.users.status",
            details=(
                f"Admin ID {admin.id} changed User ID {user.id} "
                f"status from {old_status} to {user.status}."
            ),
        )

    return user

@app.delete(
    "/api/admin/users/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_admin_user(
    user_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )

    if user.id == admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot delete your own account.",
        )

    user = assert_not_last_active_administrator(db, user)

    # Save the ID before deleting the user.
    deleted_user_id = user.id

    try:
        db.delete(user)
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to delete user.",
        )

    # Record the deletion after successful database commit.
    record_system_log(
        db=db,
        severity="WARN",
        event="User account deleted",
        source="admin.users.delete",
        details=f"Admin ID {admin.id} deleted User ID {deleted_user_id}.",
    )

@app.get("/api/admin/dashboard/summary")
def get_admin_dashboard_summary(
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    total_users = (
        db.query(func.count(User.id))
        .scalar()
    )

    active_users = (
        db.query(func.count(User.id))
        .filter(User.status == "active")
        .scalar()
    )

    pending_users = (
        db.query(func.count(User.id))
        .filter(User.status == "pending")
        .scalar()
    )

    suspended_users = (
        db.query(func.count(User.id))
        .filter(User.status == "suspended")
        .scalar()
    )

    admin_users = (
        db.query(func.count(User.id))
        .filter(User.role == "admin")
        .scalar()
    )

    total_translations = db.query(func.count(Translation.id)).scalar()

    # Users with at least one translation today, by the database's own clock.
    active_today = (
        db.query(func.count(func.distinct(Translation.user_id)))
        .filter(func.date(Translation.created_at) == func.current_date())
        .scalar()
    )

    return {
        "total_users": total_users,
        "active_users": active_users,
        "pending_users": pending_users,
        "suspended_users": suspended_users,
        "admin_users": admin_users,
        "translations": total_translations,
        "active_today": active_today,
        "videos": video_summary(db),
    }

# ==========================================
# PSL DICTIONARY ADMIN APIs
# ==========================================

@app.post(
    "/api/admin/psl-dictionary",
    response_model=PSLDictionaryResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_psl_sign(
    request: PSLDictionaryCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    new_sign = PSLDictionary(
        word=request.word,
        description=request.description,
        category=request.category,
        video_url=request.video_url,
        image_url=request.image_url,
        status=request.status,
    )

    try:
        db.add(new_sign)
        db.commit()
        db.refresh(new_sign)

    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to create PSL dictionary entry.",
        )

    record_system_log(
        db=db,
        severity="INFO",
        event="PSL dictionary entry created",
        source="admin.psl_dictionary.create",
        details=f"Admin ID {admin.id} created sign ID {new_sign.id}.",
    )

    return new_sign


@app.get(
    "/api/admin/psl-dictionary",
    response_model=list[PSLDictionaryResponse],
)
def list_psl_signs(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return (
        db.query(PSLDictionary)
        .order_by(PSLDictionary.created_at.desc(), PSLDictionary.id.desc())
        .all()
    )


@app.get(
    "/api/admin/psl-dictionary/{sign_id}",
    response_model=PSLDictionaryResponse,
)
def get_psl_sign(
    sign_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    sign = (
        db.query(PSLDictionary)
        .filter(PSLDictionary.id == sign_id)
        .first()
    )

    if sign is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="PSL dictionary entry not found.",
        )

    return sign


@app.put(
    "/api/admin/psl-dictionary/{sign_id}",
    response_model=PSLDictionaryResponse,
)
def update_psl_sign(
    sign_id: int,
    request: PSLDictionaryUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    sign = (
        db.query(PSLDictionary)
        .filter(PSLDictionary.id == sign_id)
        .first()
    )

    if sign is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="PSL dictionary entry not found.",
        )

    sign.word = request.word
    sign.description = request.description
    sign.category = request.category
    sign.video_url = request.video_url
    sign.image_url = request.image_url
    sign.status = request.status

    try:
        db.commit()
        db.refresh(sign)

    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to update PSL dictionary entry.",
        )

    record_system_log(
        db=db,
        severity="INFO",
        event="PSL dictionary entry updated",
        source="admin.psl_dictionary.update",
        details=f"Admin ID {admin.id} updated sign ID {sign.id}.",
    )

    return sign
# ==========================================
# PSL DICTIONARY MEDIA UPLOAD
# ==========================================

@app.post(
    "/api/admin/psl-dictionary/{sign_id}/media",
    response_model=PSLDictionaryResponse,
)
async def upload_psl_sign_media(
    sign_id: int,
    media_type: str,
    file: UploadFile = File(...),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    # Find the PSL sign
    sign = db.query(PSLDictionary).filter(
        PSLDictionary.id == sign_id
    ).first()

    if not sign:
        raise HTTPException(
            status_code=404,
            detail="PSL sign not found.",
        )

    # Validate media type
    if media_type not in ["video", "image"]:
        raise HTTPException(
            status_code=400,
            detail="Media type must be video or image.",
        )

    # Allowed file types and size limits
    if media_type == "video":
        allowed_extensions = {".mp4", ".webm", ".mov"}
        allowed_content_types = {
            "video/mp4",
            "video/webm",
            "video/quicktime",
        }
        max_size = 50 * 1024 * 1024  # 50 MB
        target_dir = VIDEO_DIR
    else:
        allowed_extensions = {".jpg", ".jpeg", ".png", ".webp"}
        allowed_content_types = {
            "image/jpeg",
            "image/png",
            "image/webp",
        }
        max_size = 5 * 1024 * 1024  # 5 MB
        target_dir = IMAGE_DIR

    extension = Path(file.filename or "").suffix.lower()

    if extension not in allowed_extensions:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file extension.",
        )

    if file.content_type not in allowed_content_types:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file content type.",
        )

    # Save file with a unique name
    filename = f"{uuid4().hex}{extension}"
    file_path = target_dir / filename
    file_size = 0

    try:
        with file_path.open("wb") as buffer:
            while chunk := await file.read(1024 * 1024):
                file_size += len(chunk)

                if file_size > max_size:
                    raise HTTPException(
                        status_code=413,
                        detail="File is too large.",
                    )

                buffer.write(chunk)

        with file_path.open("rb") as written:
            header = written.read(16)
        if not media_signature_matches(extension, header):
            raise HTTPException(
                status_code=400,
                detail="The file content doesn’t match its type.",
            )

        media_url = f"/uploads/{media_type}s/{filename}"

        if media_type == "video":
            sign.video_url = media_url
        else:
            sign.image_url = media_url

        db.commit()
        db.refresh(sign)

        record_system_log(
            db,
            severity="INFO",
            event=f"PSL sign {media_type} uploaded",
            source="admin.psl_dictionary.media",
            details=f"{media_type.title()} uploaded for PSL sign ID {sign_id}.",
        )

        return sign

    except HTTPException:
        if file_path.exists():
            file_path.unlink()
        raise

    except Exception:
        db.rollback()

        if file_path.exists():
            file_path.unlink()

        raise HTTPException(
            status_code=500,
            detail="Media upload failed.",
        )

    finally:
        await file.close()

@app.delete(
    "/api/admin/psl-dictionary/{sign_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_psl_sign(
    sign_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    sign = (
        db.query(PSLDictionary)
        .filter(PSLDictionary.id == sign_id)
        .first()
    )

    if sign is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="PSL dictionary entry not found.",
        )

    deleted_sign_id = sign.id

    try:
        db.delete(sign)
        db.commit()

    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to delete PSL dictionary entry.",
        )

    record_system_log(
        db=db,
        severity="WARN",
        event="PSL dictionary entry deleted",
        source="admin.psl_dictionary.delete",
        details=f"Admin ID {admin.id} deleted sign ID {deleted_sign_id}.",
    )


@app.post(
    "/api/admin/knowledge-base",
    response_model=KnowledgeArticleResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_knowledge_article(
    request: KnowledgeArticleCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    new_article = KnowledgeArticle(
        title=request.title,
        content=request.content,
        category=request.category,
        status=request.status,
        author_id=admin.id,
    )

    try:
        db.add(new_article)
        db.commit()
        db.refresh(new_article)
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Unable to create knowledge base article.",
        )

    record_system_log(
        db=db,
        severity="INFO",
        event="Knowledge base article created",
        source="admin.knowledge_base.create",
        details=f"Admin ID {admin.id} created article ID {new_article.id}.",
    )

    return new_article


@app.get(
    "/api/admin/knowledge-base",
    response_model=list[KnowledgeArticleResponse],
)
def list_knowledge_articles(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return (
        db.query(KnowledgeArticle)
        .order_by(
            KnowledgeArticle.created_at.desc(),
            KnowledgeArticle.id.desc(),
        )
        .all()
    )


@app.get(
    "/api/admin/knowledge-base/{article_id}",
    response_model=KnowledgeArticleResponse,
)
def get_knowledge_article(
    article_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    article = (
        db.query(KnowledgeArticle)
        .filter(KnowledgeArticle.id == article_id)
        .first()
    )

    if article is None:
        raise HTTPException(
            status_code=404,
            detail="Knowledge base article not found.",
        )

    return article


@app.put(
    "/api/admin/knowledge-base/{article_id}",
    response_model=KnowledgeArticleResponse,
)
def update_knowledge_article(
    article_id: int,
    request: KnowledgeArticleUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    article = (
        db.query(KnowledgeArticle)
        .filter(KnowledgeArticle.id == article_id)
        .first()
    )

    if article is None:
        raise HTTPException(
            status_code=404,
            detail="Knowledge base article not found.",
        )

    article.title = request.title
    article.content = request.content
    article.category = request.category
    article.status = request.status

    try:
        db.commit()
        db.refresh(article)
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Unable to update knowledge base article.",
        )

    record_system_log(
        db=db,
        severity="INFO",
        event="Knowledge base article updated",
        source="admin.knowledge_base.update",
        details=f"Admin ID {admin.id} updated article ID {article.id}.",
    )

    return article


@app.delete(
    "/api/admin/knowledge-base/{article_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_knowledge_article(
    article_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    article = (
        db.query(KnowledgeArticle)
        .filter(KnowledgeArticle.id == article_id)
        .first()
    )

    if article is None:
        raise HTTPException(
            status_code=404,
            detail="Knowledge base article not found.",
        )

    deleted_article_id = article.id

    try:
        db.delete(article)
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Unable to delete knowledge base article.",
        )

    record_system_log(
        db=db,
        severity="WARN",
        event="Knowledge base article deleted",
        source="admin.knowledge_base.delete",
        details=f"Admin ID {admin.id} deleted article ID {deleted_article_id}.",
    )

@app.get(
    "/api/admin/system-logs",
    response_model=list[SystemLogResponse],
)
def get_system_logs(
    limit: int = Query(default=500, ge=1, le=1000),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    logs = (
        db.query(SystemLog)
        .order_by(SystemLog.timestamp.desc(), SystemLog.id.desc())
        .limit(limit)
        .all()
    )

    return logs

# ==========================================
# PSL DICTIONARY MEDIA UPLOAD
# ==========================================

# ==========================================
# PROCESSING ACTIVITY APIs
# ==========================================

@app.post(
    "/api/processing-activity",
    response_model=ProcessingActivityResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_processing_activity(
    request: ProcessingActivityCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    request_id = f"REQ-{datetime.now(timezone.utc).year}-{uuid4().hex[:8].upper()}"

    new_activity = ProcessingActivity(
        request_id=request_id,
        user_id=user.id,
        input_source=request.input_source,
        output_type="psl_avatar_video",
        status="pending",
        clip_duration_seconds=request.clip_duration_seconds,
    )

    try:
        db.add(new_activity)
        db.commit()
        db.refresh(new_activity)

    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to create processing activity.",
        )

    record_system_log(
        db=db,
        severity="INFO",
        event="PSL processing request created",
        source="processing.create",
        request_id=request_id,
        details=f"User ID {user.id} submitted a PSL processing request.",
    )

    return new_activity


@app.get(
    "/api/admin/processing-activity",
    response_model=list[ProcessingActivityResponse],
)
def list_processing_activities(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return (
        db.query(ProcessingActivity)
        .order_by(
            ProcessingActivity.created_at.desc(),
            ProcessingActivity.id.desc(),
        )
        .all()
    )


@app.get(
    "/api/admin/processing-activity/{activity_id}",
    response_model=ProcessingActivityResponse,
)
def get_processing_activity(
    activity_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    activity = (
        db.query(ProcessingActivity)
        .filter(ProcessingActivity.id == activity_id)
        .first()
    )

    if activity is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Processing activity not found.",
        )

    return activity


@app.patch(
    "/api/admin/processing-activity/{activity_id}",
    response_model=ProcessingActivityResponse,
)
def update_processing_activity(
    activity_id: int,
    request: ProcessingActivityUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    activity = (
        db.query(ProcessingActivity)
        .filter(ProcessingActivity.id == activity_id)
        .first()
    )

    if activity is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Processing activity not found.",
        )

    activity.status = request.status
    activity.processing_time_seconds = request.processing_time_seconds
    activity.error_message = request.error_message

    if request.status in ["completed", "failed"]:
        activity.completed_at = datetime.now(timezone.utc)
    else:
        activity.completed_at = None

    try:
        db.commit()
        db.refresh(activity)

    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to update processing activity.",
        )

    record_system_log(
        db=db,
        severity="INFO" if request.status != "failed" else "ERROR",
        event="PSL processing status updated",
        source="processing.update",
        request_id=activity.request_id,
        details=(
            f"Admin ID {admin.id} updated request "
            f"{activity.request_id} to {activity.status}."
        ),
    )

    return activity


# ==========================================
# TRANSLATION APIs (sign video -> text)
# ==========================================
import time
from typing import Literal

from fastapi.concurrency import run_in_threadpool

from models import Translation
from recognizer import MODEL_NAME, recognize_video
from recognizer import is_available as recognizer_is_available
from schemas import TranslationResponse

# Private temp folder: NOT mounted as static files, so user videos are never
# public. Files here live only while the recognizer runs (see translate_video).
TRANSLATION_DIR = BASE_DIR / "private_uploads" / "translation_inputs"
TRANSLATION_DIR.mkdir(parents=True, exist_ok=True)

# Same limits as the quality check (config/quality-criteria.json -> "upload"):
# the file sent here is the one that already passed that check.
from quality.criteria import load_criteria as _load_quality_criteria

_UPLOAD_LIMITS = _load_quality_criteria()["upload"]
TRANSLATION_MAX_MB = _UPLOAD_LIMITS["maxSizeMB"]
TRANSLATION_MAX_BYTES = int(float(TRANSLATION_MAX_MB) * 1024 * 1024)
TRANSLATION_EXTENSIONS = {f".{ext}" for ext in _UPLOAD_LIMITS["allowedExtensions"]}
TRANSLATION_CONTENT_TYPES = {
    "video/mp4",
    "video/webm",
    "video/quicktime",
}


def looks_like_video(header: bytes, extension: str) -> bool:
    """Check real file signature instead of trusting the browser's headers."""
    if extension == ".mp4":
        return len(header) >= 12 and header[4:8] == b"ftyp"
    if extension == ".mov":
        return len(header) >= 8 and header[4:8] in {b"ftyp", b"moov", b"mdat", b"wide", b"free", b"skip"}
    if extension == ".webm":
        return header[:4] == b"\x1a\x45\xdf\xa3"
    return False


@app.get("/api/translate/status")
def translate_status(user: User = Depends(get_current_user)):
    """Whether sign recognition can run. Lets the app skip re-sending a video
    that cannot be translated yet (a passed quality check is not a translation)."""
    return {"available": recognizer_is_available()}


@app.post(
    "/api/translate",
    response_model=TranslationResponse,
    status_code=status.HTTP_201_CREATED,
)
async def translate_video(
    file: UploadFile = File(...),
    input_source: Literal["camera", "upload"] = Query("upload"),
    clip_duration_seconds: int | None = Query(None, ge=0, le=36000),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # No recognition model connected: answer before storing or recording
    # anything, so no placeholder translation is ever saved.
    if not recognizer_is_available():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "RECOGNIZER_UNAVAILABLE",
                "message": "The PSL recognition model isn’t connected yet, so no translation was produced.",
            },
        )

    extension = Path(file.filename or "").suffix.lower()
    # MediaRecorder sends e.g. "video/webm;codecs=vp9" - keep only the base type.
    base_type = (file.content_type or "").split(";")[0].strip().lower()

    if extension not in TRANSLATION_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file type. Use MP4, WebM or MOV.",
        )

    if base_type not in TRANSLATION_CONTENT_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Unsupported video content type.",
        )

    saved_path = TRANSLATION_DIR / f"{uuid4().hex}{extension}"
    activity = None
    started = time.perf_counter()

    try:
        # ---- 1. Save the upload safely (size limit + signature check) ----
        size = 0
        with saved_path.open("wb") as buffer:
            while chunk := await file.read(1024 * 1024):
                if size == 0 and not looks_like_video(chunk[:16], extension):
                    raise HTTPException(
                        status_code=400,
                        detail="This file is not a valid video.",
                    )
                size += len(chunk)
                if size > TRANSLATION_MAX_BYTES:
                    raise HTTPException(
                        status_code=413,
                        detail=f"Video is too large (maximum {TRANSLATION_MAX_MB} MB).",
                    )
                buffer.write(chunk)

        if size == 0:
            raise HTTPException(status_code=400, detail="The video is empty.")

        # ---- 2. Create the processing activity (shows in admin panel) ----
        request_id = (
            f"REQ-{datetime.now(timezone.utc).year}-{uuid4().hex[:8].upper()}"
        )
        activity = ProcessingActivity(
            request_id=request_id,
            user_id=user.id,
            input_source=input_source,
            output_type="text_translation",
            status="processing",
            clip_duration_seconds=clip_duration_seconds,
        )
        db.add(activity)
        db.commit()
        db.refresh(activity)

        # ---- 3. Run the recognizer without blocking the server ----
        try:
            result = await run_in_threadpool(recognize_video, saved_path)
        finally:
            # The video is only needed for recognition. Delete it straight away;
            # only the text result and metadata are kept. Never used for training.
            saved_path.unlink(missing_ok=True)

        elapsed = round(time.perf_counter() - started, 2)

        translation = Translation(
            request_id=request_id,
            user_id=user.id,
            activity_id=activity.id,
            input_source=input_source,
            original_filename=(file.filename or "")[:255] or None,
            video_path=None,
            text_en=result["text_en"],
            text_ur=result["text_ur"],
            confidence=result.get("confidence"),
            model_name=MODEL_NAME,
        )
        activity.status = "completed"
        activity.processing_time_seconds = elapsed
        activity.completed_at = datetime.now(timezone.utc)
        db.add(translation)
        db.commit()
        db.refresh(translation)

        record_system_log(
            db,
            severity="INFO",
            event="Translation completed",
            source="translate",
            request_id=request_id,
            details=f"User ID {user.id} translation finished in {elapsed}s.",
        )
        return translation

    except HTTPException:
        db.rollback()
        if saved_path.exists():
            saved_path.unlink()
        raise

    except Exception as error:
        db.rollback()
        if saved_path.exists():
            saved_path.unlink()
        if activity is not None:
            try:
                activity.status = "failed"
                activity.error_message = str(error)[:500]
                activity.completed_at = datetime.now(timezone.utc)
                db.commit()
            except SQLAlchemyError:
                db.rollback()
        record_system_log(
            db,
            severity="ERROR",
            event="Translation failed",
            source="translate",
            request_id=activity.request_id if activity else None,
            details=f"Translation failed for User ID {user.id}.",
        )
        raise HTTPException(
            status_code=500,
            detail="Translation failed. Please try again.",
        )

    finally:
        await file.close()


@app.get("/api/translations", response_model=list[TranslationResponse])
def list_my_translations(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(Translation)
        .filter(Translation.user_id == user.id)
        .order_by(Translation.created_at.desc(), Translation.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )


@app.get("/api/translations/{translation_id}", response_model=TranslationResponse)
def get_my_translation(
    translation_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item = (
        db.query(Translation)
        .filter(Translation.id == translation_id, Translation.user_id == user.id)
        .first()
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Translation not found.")
    return item


@app.delete("/api/translations/{translation_id}", status_code=204)
def delete_my_translation(
    translation_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item = (
        db.query(Translation)
        .filter(Translation.id == translation_id, Translation.user_id == user.id)
        .first()
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Translation not found.")

    video_path = item.video_path
    db.delete(item)
    db.commit()

    if video_path:
        Path(video_path).unlink(missing_ok=True)


# ==========================================
# VIDEO QUALITY GATE + PRIVATE STORAGE APIs (see videos.py)
# ==========================================
# Imported at the end because videos.py uses get_db / get_current_user above.
from videos import router as videos_router, video_summary  # noqa: E402

app.include_router(videos_router)

# Google Sign-In (see google_auth.py). Imported last for the same reason.
from google_auth import router as google_router  # noqa: E402

app.include_router(google_router)
