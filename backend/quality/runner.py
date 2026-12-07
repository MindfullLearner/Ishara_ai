"""Start the MediaPipe worker in its own Python and collect its output."""
from __future__ import annotations

import json
import os
import subprocess
import sys
import threading
from pathlib import Path
from typing import Callable

from .criteria import REPO_ROOT, criteria_path

BACKEND_DIR = Path(__file__).resolve().parents[1]
WORKER_SCRIPT = Path(__file__).resolve().parent / "worker.py"
DEFAULT_MODELS_DIR = REPO_ROOT / "frontend" / "public" / "mediapipe" / "models"
WORKER_TIMEOUT_SECONDS = int(os.getenv("QUALITY_WORKER_TIMEOUT", "300"))


class QualityUnavailable(RuntimeError):
    """The worker could not run (missing Python, packages or models)."""


class VideoUnreadable(RuntimeError):
    """The worker ran but could not decode the video."""


def worker_python() -> Path | None:
    configured = os.getenv("QUALITY_WORKER_PYTHON")
    candidates = [Path(configured)] if configured else []
    venv = BACKEND_DIR / ".venv-quality"
    candidates += [venv / "Scripts" / "python.exe", venv / "bin" / "python"]
    for candidate in candidates:
        if candidate.exists():
            return candidate
    return None


def models_dir() -> Path:
    override = os.getenv("QUALITY_MODELS_DIR")
    return Path(override) if override else DEFAULT_MODELS_DIR


def worker_status() -> dict:
    python = worker_python()
    models = models_dir()
    return {
        "python_found": python is not None,
        "models_found": (models / "hand_landmarker.task").exists() and (models / "pose_landmarker_lite.task").exists(),
    }


def run_worker(video_path: Path, on_progress: Callable[[float], None] | None = None) -> tuple[dict, list[dict]]:
    python = worker_python()
    if python is None:
        raise QualityUnavailable("Quality worker Python not found (backend/.venv-quality or QUALITY_WORKER_PYTHON).")
    if not worker_status()["models_found"]:
        raise QualityUnavailable("MediaPipe model files not found.")

    creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0) if sys.platform == "win32" else 0
    process = subprocess.Popen(
        [str(python), str(WORKER_SCRIPT), str(video_path), str(criteria_path()), str(models_dir())],
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        stdin=subprocess.DEVNULL,
        text=True,
        encoding="utf-8",
        creationflags=creationflags,
    )
    timer = threading.Timer(WORKER_TIMEOUT_SECONDS, process.kill)
    timer.start()
    result = None
    error = None
    try:
        assert process.stdout is not None
        for line in process.stdout:
            line = line.strip()
            if not line.startswith("{"):
                continue
            try:
                message = json.loads(line)
            except json.JSONDecodeError:
                continue
            kind = message.get("type")
            if kind == "progress" and on_progress:
                on_progress(float(message.get("value") or 0))
            elif kind == "result":
                result = message
            elif kind == "error":
                error = message
        process.wait()
    finally:
        timer.cancel()

    if error and error.get("code") == "UNREADABLE":
        raise VideoUnreadable(error.get("detail") or "unreadable")
    if result is None:
        detail = (error or {}).get("detail") or f"worker exited with code {process.returncode}"
        raise QualityUnavailable(detail)
    return result["meta"], result.get("observations") or []
