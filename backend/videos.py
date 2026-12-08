"""Video quality gate + private storage + admin review APIs.

Flow for an upload:
  1. POST /api/videos  -> file is validated (type, signature, size, consent,
     rate limit) and written to a private temp folder; a check job starts.
  2. Background task runs the MediaPipe worker and evaluates the shared
     criteria (config/quality-criteria.json).
  3. The temp file is deleted as soon as the check finishes - pass, fail or
     error. Only metadata is kept (a processing_activity row: status, timing,
     reason codes). See docs/VIDEO_PRIVACY.md.
  4. The client polls GET /api/videos/jobs/{job_id}.

Privacy policy (enforced here):
  * User videos are processed temporarily and never retained after the check.
  * They are never added to a training, fine-tuning, evaluation or research
    dataset. There is no such pipeline in ISHARA AI.
  * Temp files are removed on every exit path, and stale ones (e.g. after a
    crash) are swept on the next upload.

video_submissions rows created before this policy still exist and stay
accessible to their owner (who can delete them) and to administrators, with
every administrator access written to video_access_log. No new rows are
created. Videos are never served as static files.
"""
from __future__ import annotations

import threading
import time
from collections import deque
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Literal
from uuid import uuid4

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Response,
    UploadFile,
    status,
)
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, or_
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from main import get_current_user, get_db, record_system_log, require_admin
from models import ProcessingActivity, User, VideoAccessLog, VideoSubmission
from quality import runner
from quality.criteria import load_criteria
from quality.evaluate import evaluate_clip, unavailable_result
from storage import BACKEND_DIR, InvalidStorageKey, get_video_storage

router = APIRouter()

TEMP_DIR = BACKEND_DIR / "storage" / "tmp"
MEDIA_TYPES = {"mp4": "video/mp4", "webm": "video/webm", "mov": "video/quicktime"}
ACCEPTED_CONTENT_TYPES = {
    "video/mp4",
    "video/webm",
    "video/quicktime",
    "application/octet-stream",
    "",
}
QT_ATOMS = {b"ftyp", b"moov", b"mdat", b"wide", b"free", b"skip", b"pnot"}
JOB_TTL_SECONDS = 3600
# Temp files older than this are leftovers from an interrupted check.
STALE_TEMP_SECONDS = 3600

_jobs: dict[str, dict] = {}
_jobs_lock = threading.Lock()
_attempts: dict[int, deque] = {}
_attempts_lock = threading.Lock()


# ---------------------------------------------------------------- helpers

def upload_limits() -> dict:
    return load_criteria()["upload"]


def looks_like_allowed_video(header: bytes, extension: str) -> bool:
    """Check the real file signature, never the browser-supplied type."""
    if extension in {"mp4", "mov"}:
        return len(header) >= 8 and header[4:8] in QT_ATOMS
    if extension == "webm":
        return header[:4] == b"\x1a\x45\xdf\xa3"
    return False


def _iso(value: datetime | None) -> str | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.isoformat()


def serialize(sub: VideoSubmission, *, user: User | None = None, include_check: bool = True) -> dict:
    data = {
        "id": sub.id,
        "user_id": sub.user_id,
        "file_ext": sub.file_ext,
        "size_bytes": sub.size_bytes,
        "duration_seconds": sub.duration_seconds,
        "width": sub.width,
        "height": sub.height,
        "quality_score": sub.quality_score,
        "status": sub.status,
        "source": sub.source,
        "original_filename": sub.original_filename,
        "consent_given": sub.consent_given,
        "consent_at": _iso(sub.consent_at),
        "created_at": _iso(sub.created_at),
        "reviewed_by": sub.reviewed_by,
        "reviewed_at": _iso(sub.reviewed_at),
        "notes": sub.notes,
    }
    if include_check:
        data["quality_check"] = sub.quality_check
    if user is not None:
        data["user"] = {"id": user.id, "full_name": user.full_name, "email": user.email}
    return data


def log_access(db: Session, sub_id: int | None, actor: User, action: str, details: str = "") -> None:
    try:
        db.add(VideoAccessLog(
            submission_id=sub_id,
            actor_id=actor.id,
            actor_role=actor.role,
            action=action,
            details=details[:1000] or None,
        ))
        db.commit()
    except SQLAlchemyError:
        db.rollback()


def check_rate_limit(user_id: int) -> None:
    limit = int(upload_limits().get("maxUploadsPerHour", 20))
    now = time.monotonic()
    with _attempts_lock:
        bucket = _attempts.setdefault(user_id, deque())
        while bucket and now - bucket[0] > 3600:
            bucket.popleft()
        if len(bucket) >= limit:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Upload limit reached ({limit} per hour). Please try again later.",
            )
        bucket.append(now)


def _purge_jobs() -> None:
    cutoff = time.time() - JOB_TTL_SECONDS
    with _jobs_lock:
        for job_id in [k for k, v in _jobs.items() if v["created"] < cutoff]:
            _jobs.pop(job_id, None)


def sweep_stale_temp_files(directory: Path = TEMP_DIR, max_age_seconds: int = STALE_TEMP_SECONDS) -> int:
    """Delete temp videos left behind by an interrupted check. Returns the count removed."""
    if not directory.is_dir():
        return 0
    cutoff = time.time() - max_age_seconds
    removed = 0
    for path in directory.iterdir():
        try:
            if path.is_file() and path.stat().st_mtime < cutoff:
                path.unlink(missing_ok=True)
                removed += 1
        except OSError:
            continue
    return removed


def _update_job(job_id: str, **changes) -> None:
    with _jobs_lock:
        if job_id in _jobs:
            _jobs[job_id].update(changes)


def _new_request_id() -> str:
    return f"REQ-{datetime.now(timezone.utc).year}-{uuid4().hex[:8].upper()}"


def _get_owned_or_admin(db: Session, video_id: int, user: User) -> VideoSubmission:
    sub = db.get(VideoSubmission, video_id)
    if sub is None or (sub.user_id != user.id and user.role != "admin"):
        # Same answer for "missing" and "not yours": no information leak.
        raise HTTPException(status_code=404, detail="Video not found.")
    return sub


def _delete_submission(db: Session, sub: VideoSubmission) -> None:
    key = sub.file_key
    db.delete(sub)
    db.commit()
    try:
        get_video_storage().delete(key)
    except InvalidStorageKey:
        pass


# ---------------------------------------------------------------- check job

def run_quality_job(job_id: str, temp_path: Path, extension: str, user_id: int,
                    source: str, original_filename: str | None, size_bytes: int,
                    clip_duration: int | None, bind) -> None:
    """Background task: check the clip, then keep it (pass) or delete it (fail)."""
    criteria = load_criteria()
    started = time.perf_counter()
    db = Session(bind=bind)
    request_id = _new_request_id()
    _update_job(job_id, state="checking", progress=0.02)

    try:
        try:
            meta, observations = runner.run_worker(
                temp_path, on_progress=lambda p: _update_job(job_id, progress=round(0.05 + 0.9 * p, 3))
            )
            result = evaluate_clip(meta, observations, criteria)
        except runner.VideoUnreadable:
            result = evaluate_clip({"readable": False}, [], criteria)
        except runner.QualityUnavailable as error:
            temp_path.unlink(missing_ok=True)
            record_system_log(db, "ERROR", "Video quality check unavailable", "videos.quality",
                              f"User ID {user_id}: {error}", request_id)
            _update_job(job_id, state="error", progress=1.0, result=unavailable_result(criteria))
            return

        elapsed = round(time.perf_counter() - started, 2)
        codes = ", ".join(r["code"] for r in result["reasons"]) or "none"
        duration = result.get("durationSeconds")
        activity = ProcessingActivity(
            request_id=request_id,
            user_id=user_id,
            input_source=source,
            output_type="quality_check",
            status="completed" if result["passed"] else "failed",
            clip_duration_seconds=int(duration) if duration is not None else clip_duration,
            processing_time_seconds=elapsed,
            error_message=None if result["passed"] else f"Quality check failed: {codes}"[:500],
            completed_at=datetime.now(timezone.utc),
        )
        db.add(activity)
        db.commit()

        if not result["passed"]:
            temp_path.unlink(missing_ok=True)
            record_system_log(db, "WARNING", "Video rejected by quality check", "videos.quality",
                              f"User ID {user_id}: score {result['score']}, reasons: {codes}. File deleted.",
                              request_id)
            _update_job(job_id, state="done", progress=1.0, result=result)
            return

        # Passed: the check is all the file was needed for. Delete it now; only
        # the metadata above (processing_activities) is kept.
        temp_path.unlink(missing_ok=True)
        record_system_log(db, "INFO", "Video passed quality check", "videos.quality",
                          f"User ID {user_id}: score {result['score']}. File deleted after the check.",
                          request_id)
        _update_job(job_id, state="done", progress=1.0, result=result, submission=None)
    except Exception as error:  # never leave a temp file or a hanging job behind
        db.rollback()
        temp_path.unlink(missing_ok=True)
        record_system_log(db, "ERROR", "Video check failed", "videos.quality",
                          f"User ID {user_id}: {type(error).__name__}", request_id)
        _update_job(job_id, state="error", progress=1.0, result=unavailable_result(criteria))
    finally:
        # Belt and braces: whatever happened above, the upload is not kept.
        temp_path.unlink(missing_ok=True)
        db.close()


# ---------------------------------------------------------------- user endpoints

@router.get("/api/videos/quality/status")
def quality_status(user: User = Depends(get_current_user)):
    state = runner.worker_status()
    limits = upload_limits()
    return {
        "available": state["python_found"] and state["models_found"],
        **state,
        "max_size_mb": limits["maxSizeMB"],
        "allowed_extensions": limits["allowedExtensions"],
        "retention": "deleted_after_check",
        "used_for_training": False,
    }


@router.post("/api/videos", status_code=status.HTTP_202_ACCEPTED)
async def upload_video(
    background: BackgroundTasks,
    file: UploadFile = File(...),
    consent: bool = Form(False),
    source: Literal["camera", "upload"] = Form("upload"),
    clip_duration_seconds: int | None = Form(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    limits = upload_limits()
    try:
        if not consent:
            raise HTTPException(status_code=400, detail="Please confirm consent before submitting your video.")

        extension = Path(file.filename or "").suffix.lower().lstrip(".")
        if extension not in limits["allowedExtensions"]:
            raise HTTPException(status_code=400, detail="Unsupported file type. Use MP4, WebM or MOV.")
        base_type = (file.content_type or "").split(";")[0].strip().lower()
        if base_type not in ACCEPTED_CONTENT_TYPES:
            raise HTTPException(status_code=400, detail="Unsupported video content type.")

        check_rate_limit(user.id)

        max_bytes = int(float(limits["maxSizeMB"]) * 1024 * 1024)
        TEMP_DIR.mkdir(parents=True, exist_ok=True)
        temp_path = TEMP_DIR / f"{uuid4().hex}.{extension}"
        size = 0
        try:
            with temp_path.open("wb") as buffer:
                while chunk := await file.read(1024 * 1024):
                    if size == 0 and not looks_like_allowed_video(chunk[:16], extension):
                        raise HTTPException(status_code=400, detail="This file is not a valid video.")
                    size += len(chunk)
                    if size > max_bytes:
                        raise HTTPException(status_code=413, detail=f"Video is too large (maximum {limits['maxSizeMB']} MB).")
                    buffer.write(chunk)
            if size == 0:
                raise HTTPException(status_code=400, detail="The video is empty.")
        except BaseException:
            temp_path.unlink(missing_ok=True)
            raise
    finally:
        await file.close()

    _purge_jobs()
    sweep_stale_temp_files()
    job_id = uuid4().hex
    with _jobs_lock:
        _jobs[job_id] = {"user_id": user.id, "state": "queued", "progress": 0.0,
                         "result": None, "submission": None, "created": time.time()}
    background.add_task(run_quality_job, job_id, temp_path, extension, user.id, source,
                        file.filename, size, clip_duration_seconds, db.get_bind())
    return {"job_id": job_id, "state": "queued", "progress": 0.0}


@router.get("/api/videos/jobs/{job_id}")
def get_job(job_id: str, user: User = Depends(get_current_user)):
    with _jobs_lock:
        job = dict(_jobs.get(job_id) or {})
    if not job or job["user_id"] != user.id:
        raise HTTPException(status_code=404, detail="Check not found.")
    return {"job_id": job_id, "state": job["state"], "progress": job["progress"],
            "result": job["result"], "submission": job["submission"]}


@router.get("/api/videos")
def list_my_videos(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (db.query(VideoSubmission)
            .filter(VideoSubmission.user_id == user.id)
            .order_by(VideoSubmission.created_at.desc(), VideoSubmission.id.desc())
            .offset(offset).limit(limit).all())
    return [serialize(r) for r in rows]


@router.get("/api/videos/{video_id}")
def get_video(video_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    sub = _get_owned_or_admin(db, video_id, user)
    if user.role == "admin":
        log_access(db, sub.id, user, "view")
    return serialize(sub)


@router.get("/api/videos/{video_id}/stream")
def stream_video(video_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    sub = _get_owned_or_admin(db, video_id, user)
    try:
        path = get_video_storage().path_for(sub.file_key)
    except InvalidStorageKey:
        raise HTTPException(status_code=404, detail="Video not found.")
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Video file is missing.")
    if user.role == "admin":
        log_access(db, sub.id, user, "stream")
    return FileResponse(
        path,
        media_type=MEDIA_TYPES.get(sub.file_ext, "application/octet-stream"),
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
                 "Content-Disposition": "inline"},
    )


@router.delete("/api/videos/{video_id}", status_code=204)
def delete_my_video(video_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    sub = db.get(VideoSubmission, video_id)
    if sub is None or sub.user_id != user.id:
        raise HTTPException(status_code=404, detail="Video not found.")
    sub_id = sub.id
    _delete_submission(db, sub)
    log_access(db, None, user, "delete", f"Owner deleted video #{sub_id}.")
    record_system_log(db, "INFO", "Video deleted by owner", "videos.delete", f"User ID {user.id} deleted video #{sub_id}.")
    return Response(status_code=204)


# ---------------------------------------------------------------- admin endpoints

class AdminVideoUpdate(BaseModel):
    status: Literal["accepted", "under_review", "approved", "rejected"] | None = None
    notes: str | None = Field(default=None, max_length=2000)


@router.get("/api/admin/videos")
def admin_list_videos(
    status_filter: Literal["accepted", "under_review", "approved", "rejected"] | None = Query(None, alias="status"),
    source: Literal["camera", "upload"] | None = None,
    search: str | None = Query(None, max_length=100),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    query = db.query(VideoSubmission, User).join(User, User.id == VideoSubmission.user_id)
    if status_filter:
        query = query.filter(VideoSubmission.status == status_filter)
    if source:
        query = query.filter(VideoSubmission.source == source)
    if search:
        like = f"%{search.strip().lower()}%"
        conditions = [func.lower(User.full_name).like(like), func.lower(User.email).like(like),
                      func.lower(VideoSubmission.original_filename).like(like)]
        if search.strip().lstrip("#").isdigit():
            conditions.append(VideoSubmission.id == int(search.strip().lstrip("#")))
        query = query.filter(or_(*conditions))
    total = query.count()
    rows = (query.order_by(VideoSubmission.created_at.desc(), VideoSubmission.id.desc())
            .offset((page - 1) * page_size).limit(page_size).all())
    counts = dict(db.query(VideoSubmission.status, func.count(VideoSubmission.id))
                  .group_by(VideoSubmission.status).all())
    return {
        "items": [serialize(sub, user=owner, include_check=False) for sub, owner in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
        "counts": {s: counts.get(s, 0) for s in ("accepted", "under_review", "approved", "rejected")},
    }


@router.get("/api/admin/videos/{video_id}")
def admin_get_video(video_id: int, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    sub = db.get(VideoSubmission, video_id)
    if sub is None:
        raise HTTPException(status_code=404, detail="Video not found.")
    owner = db.get(User, sub.user_id)
    log_access(db, sub.id, admin, "view")
    return serialize(sub, user=owner)


@router.patch("/api/admin/videos/{video_id}")
def admin_update_video(video_id: int, request: AdminVideoUpdate,
                       admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    sub = db.get(VideoSubmission, video_id)
    if sub is None:
        raise HTTPException(status_code=404, detail="Video not found.")
    changes = []
    if request.status is not None and request.status != sub.status:
        changes.append(f"status {sub.status} -> {request.status}")
        sub.status = request.status
    if request.notes is not None:
        sub.notes = request.notes.strip() or None
        changes.append("notes updated")
    if changes:
        sub.reviewed_by = admin.id
        sub.reviewed_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(sub)
        action = {"approved": "approve", "rejected": "reject"}.get(request.status or "", "update")
        log_access(db, sub.id, admin, action, "; ".join(changes))
        record_system_log(db, "INFO", "Video submission reviewed", "videos.admin",
                          f"Admin ID {admin.id} on video #{sub.id}: {'; '.join(changes)}.")
    return serialize(sub, user=db.get(User, sub.user_id))


@router.delete("/api/admin/videos/{video_id}", status_code=204)
def admin_delete_video(video_id: int, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    sub = db.get(VideoSubmission, video_id)
    if sub is None:
        raise HTTPException(status_code=404, detail="Video not found.")
    sub_id, owner_id = sub.id, sub.user_id
    _delete_submission(db, sub)
    log_access(db, None, admin, "delete", f"Admin deleted video #{sub_id} (owner User ID {owner_id}).")
    record_system_log(db, "WARNING", "Video deleted by admin", "videos.admin",
                      f"Admin ID {admin.id} deleted video #{sub_id} of User ID {owner_id}.")
    return Response(status_code=204)


@router.get("/api/admin/videos/{video_id}/access-log")
def admin_video_access_log(video_id: int, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    rows = (db.query(VideoAccessLog, User)
            .outerjoin(User, User.id == VideoAccessLog.actor_id)
            .filter(VideoAccessLog.submission_id == video_id)
            .order_by(VideoAccessLog.created_at.desc(), VideoAccessLog.id.desc())
            .limit(200).all())
    return [{
        "id": log.id,
        "action": log.action,
        "actor_id": log.actor_id,
        "actor_name": actor.full_name if actor else None,
        "actor_role": log.actor_role,
        "details": log.details,
        "created_at": _iso(log.created_at),
    } for log, actor in rows]


def video_summary(db: Session) -> dict:
    """Counts + latest submissions for the admin dashboard."""
    counts = dict(db.query(VideoSubmission.status, func.count(VideoSubmission.id))
                  .group_by(VideoSubmission.status).all())
    since = datetime.now(timezone.utc) - timedelta(days=1)
    today = db.query(func.count(VideoSubmission.id)).filter(VideoSubmission.created_at >= since).scalar() or 0
    latest = (db.query(VideoSubmission, User).join(User, User.id == VideoSubmission.user_id)
              .order_by(VideoSubmission.created_at.desc(), VideoSubmission.id.desc()).limit(5).all())
    return {
        "total": sum(counts.values()),
        "last_24h": today,
        "by_status": {s: counts.get(s, 0) for s in ("accepted", "under_review", "approved", "rejected")},
        "latest": [serialize(s, user=u, include_check=False) for s, u in latest],
    }
