"""PSL sign recognition entry point.

No real PSL model is connected yet. Until one is, `is_available()` returns
False and POST /api/translate answers 503 without saving anything, so no
made-up translation ever reaches a user's history.

To plug in the real pipeline (video -> frames -> MediaPipe landmarks -> PSL
model -> text), implement `_recognize_with_model`, set MODEL_NAME, and make
`is_available()` return True. Keep the return format the same and nothing
else in the app needs to change.

For a classroom demonstration only, ENABLE_SAMPLE_RECOGNIZER=true in
backend/.env turns on a placeholder that returns fixed sample sentences.
Those results are labelled "Sample output" in the UI and stored with
model_name "mock-recognizer-v0". It is off by default.
"""
import os
from pathlib import Path

SAMPLE_MODEL_NAME = "mock-recognizer-v0"

_SAMPLE_RESULTS = [
    ("Hello, how are you?", "ہیلو، آپ کیسے ہیں؟", 0.91),
    ("Thank you very much.", "آپ کا بہت شکریہ۔", 0.88),
    ("I need help, please.", "مجھے مدد چاہیے، براہِ مہربانی۔", 0.86),
    ("Where is the hospital?", "ہسپتال کہاں ہے؟", 0.83),
    ("My name is Ayesha.", "میرا نام عائشہ ہے۔", 0.9),
]

# Name of the real model once connected; the sample placeholder reports its own.
MODEL_NAME = SAMPLE_MODEL_NAME


class RecognizerUnavailable(RuntimeError):
    """Raised when no recognition model is connected."""


def _sample_enabled() -> bool:
    return os.getenv("ENABLE_SAMPLE_RECOGNIZER", "").strip().lower() in {"1", "true", "yes"}


def is_available() -> bool:
    """True when a recognizer can produce a translation."""
    return _sample_enabled()


def _recognize_with_sample(video_path: Path) -> dict:
    size = Path(video_path).stat().st_size
    text_en, text_ur, confidence = _SAMPLE_RESULTS[size % len(_SAMPLE_RESULTS)]
    return {"text_en": text_en, "text_ur": text_ur, "confidence": confidence}


def recognize_video(video_path: Path) -> dict:
    """Return {"text_en": str, "text_ur": str, "confidence": float}."""
    if _sample_enabled():
        return _recognize_with_sample(video_path)
    raise RecognizerUnavailable("No PSL recognition model is connected.")
