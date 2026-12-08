"""PSL sign recognition entry point.

No PSL recognition model is connected yet. Until one is, `is_available()`
returns False and POST /api/translate answers 503 RECOGNIZER_UNAVAILABLE
without storing anything, so no made-up translation ever reaches a user.

A passed quality check is NOT a translation: the quality check only says the
video is technically usable; recognition is what turns signs into text.

To plug in the real pipeline (video -> frames -> landmarks -> PSL model ->
text):
  1. implement `_recognize_with_model(video_path)` returning
     {"text_en": str, "text_ur": str, "confidence": float | None};
  2. set MODEL_NAME to the model's name/version;
  3. make `is_available()` return True once the model is loaded.
Nothing else in the app needs to change: the frontend already asks
GET /api/translate/status and shows real results when they exist.

Privacy: the model must only read the temporary file it is given. The caller
deletes that file as soon as recognition ends; user videos must never be kept
or added to any training dataset (see docs/VIDEO_PRIVACY.md).
"""
from pathlib import Path

# Name/version of the connected model (stored with each translation).
MODEL_NAME = "none"


class RecognizerUnavailable(RuntimeError):
    """Raised when no recognition model is connected."""


def is_available() -> bool:
    """True when a real recognition model can produce a translation."""
    return False


def _recognize_with_model(video_path: Path) -> dict:
    raise RecognizerUnavailable("No PSL recognition model is connected.")


def recognize_video(video_path: Path) -> dict:
    """Return {"text_en": str, "text_ur": str, "confidence": float | None}."""
    if not is_available():
        raise RecognizerUnavailable("No PSL recognition model is connected.")
    return _recognize_with_model(video_path)
