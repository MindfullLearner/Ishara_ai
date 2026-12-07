"""Private video storage behind a small interface (local disk now, S3-ready).

Files live under backend/storage/videos/YYYY/MM/DD/<uuid>.<ext>. The folder is
NOT mounted as static files: videos are only served by authenticated
endpoints. Keys are generated here, never taken from the client, and every key
is re-validated before touching the disk.
"""
from __future__ import annotations

import os
import re
import shutil
from datetime import datetime, timezone
from pathlib import Path
from typing import BinaryIO, Protocol
from uuid import uuid4

KEY_PATTERN = re.compile(r"^\d{4}/\d{2}/\d{2}/[0-9a-f]{32}\.(mp4|webm|mov)$")


class InvalidStorageKey(ValueError):
    pass


class VideoStorage(Protocol):
    def save_file(self, source: Path, extension: str) -> str: ...
    def path_for(self, key: str) -> Path: ...
    def exists(self, key: str) -> bool: ...
    def delete(self, key: str) -> None: ...
    def open(self, key: str) -> BinaryIO: ...


def validate_key(key: str) -> str:
    if not isinstance(key, str) or not KEY_PATTERN.match(key):
        raise InvalidStorageKey("invalid storage key")
    return key


def new_key(extension: str, now: datetime | None = None) -> str:
    extension = extension.lower().lstrip(".")
    if extension not in {"mp4", "webm", "mov"}:
        raise InvalidStorageKey("unsupported extension")
    now = now or datetime.now(timezone.utc)
    return f"{now:%Y/%m/%d}/{uuid4().hex}.{extension}"


class LocalVideoStorage:
    """Stores files on the local disk under a private root folder."""

    def __init__(self, root: Path):
        self.root = Path(root).resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def path_for(self, key: str) -> Path:
        validate_key(key)
        path = (self.root / key).resolve()
        if self.root not in path.parents:
            raise InvalidStorageKey("path escapes storage root")
        return path

    def save_file(self, source: Path, extension: str) -> str:
        key = new_key(extension)
        target = self.path_for(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(source), str(target))
        try:
            os.chmod(target, 0o600)
        except OSError:
            pass
        return key

    def exists(self, key: str) -> bool:
        return self.path_for(key).is_file()

    def delete(self, key: str) -> None:
        self.path_for(key).unlink(missing_ok=True)

    def open(self, key: str) -> BinaryIO:
        return self.path_for(key).open("rb")


BACKEND_DIR = Path(__file__).resolve().parent
_storage: VideoStorage | None = None


def get_video_storage() -> VideoStorage:
    """Single place to swap in an S3 implementation later."""
    global _storage
    if _storage is None:
        root = os.getenv("VIDEO_STORAGE_DIR") or str(BACKEND_DIR / "storage" / "videos")
        _storage = LocalVideoStorage(Path(root))
    return _storage


def set_video_storage(storage: VideoStorage | None) -> None:
    """Used by tests."""
    global _storage
    _storage = storage
