"""PSL sign recognition entry point.

!!! PLACEHOLDER !!!
`recognize_video` currently returns a FAKE (mock) translation so the whole
flow (record -> upload -> result -> history) can be built and demonstrated.
Replace the body with your real pipeline:
    video -> frame extraction -> MediaPipe landmarks -> PSL model -> text

Keep the return format the same and nothing else in the app needs to change.
"""
from pathlib import Path

MODEL_NAME = "mock-recognizer-v0"  # change to your real model name later

_MOCK_RESULTS = [
    ("Hello, how are you?", "ہیلو، آپ کیسے ہیں؟", 0.91),
    ("Thank you very much.", "آپ کا بہت شکریہ۔", 0.88),
    ("I need help, please.", "مجھے مدد چاہیے، براہِ مہربانی۔", 0.86),
    ("Where is the hospital?", "ہسپتال کہاں ہے؟", 0.83),
    ("My name is Ayesha.", "میرا نام عائشہ ہے۔", 0.9),
]


def recognize_video(video_path: Path) -> dict:
    """Return {"text_en": str, "text_ur": str, "confidence": float}."""
    size = Path(video_path).stat().st_size
    text_en, text_ur, confidence = _MOCK_RESULTS[size % len(_MOCK_RESULTS)]
    return {"text_en": text_en, "text_ur": text_ur, "confidence": confidence}
