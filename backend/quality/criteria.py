"""Load the shared quality criteria (config/quality-criteria.json at the repo root)."""
from __future__ import annotations

import json
import os
from functools import lru_cache
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_PATH = REPO_ROOT / "config" / "quality-criteria.json"


def criteria_path() -> Path:
    override = os.getenv("QUALITY_CRITERIA_PATH")
    return Path(override) if override else DEFAULT_PATH


@lru_cache(maxsize=1)
def load_criteria() -> dict:
    with criteria_path().open("r", encoding="utf-8") as handle:
        data = json.load(handle)
    for section in ("sampling", "clip", "frame", "upload", "reasons"):
        if section not in data:
            raise ValueError(f"quality criteria missing section: {section}")
    return data
