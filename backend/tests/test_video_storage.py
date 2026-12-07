from datetime import datetime, timezone

import pytest

from storage import InvalidStorageKey, LocalVideoStorage, new_key, validate_key


def test_key_layout():
    key = new_key("MP4", datetime(2026, 12, 6, tzinfo=timezone.utc))
    assert key.startswith("2026/12/06/") and key.endswith(".mp4")
    assert validate_key(key) == key


@pytest.mark.parametrize("bad", ["../etc/passwd", "2026/12/06/../../x.mp4", "/abs/x.mp4",
                                 "2026/12/06/notahex.mp4", "2026/12/06/" + "a" * 32 + ".exe", ""])
def test_rejects_unsafe_keys(bad):
    with pytest.raises(InvalidStorageKey):
        validate_key(bad)


def test_rejects_unknown_extension():
    with pytest.raises(InvalidStorageKey):
        new_key("exe")


def test_save_open_delete(tmp_path):
    storage = LocalVideoStorage(tmp_path / "videos")
    src = tmp_path / "upload.tmp"
    src.write_bytes(b"\x1a\x45\xdf\xa3data")
    key = storage.save_file(src, "webm")
    assert not src.exists() and storage.exists(key)
    with storage.open(key) as fh:
        assert fh.read().startswith(b"\x1a\x45\xdf\xa3")
    assert storage.path_for(key).is_relative_to((tmp_path / "videos").resolve())
    storage.delete(key)
    assert not storage.exists(key)
