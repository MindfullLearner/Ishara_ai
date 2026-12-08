# ISHARA AI — Video privacy, retention and no-training policy

This policy is enforced in code (`backend/videos.py`, `backend/main.py`
→ `translate_video`) and covered by automated tests
(`backend/tests/test_videos_api.py`, `backend/tests/test_translation.py`).

## 1. No training on user videos

* Videos that users record or upload are **never** added to a training,
  fine-tuning, evaluation or research dataset.
* ISHARA AI has no video collection or training pipeline, and none may be added
  that takes user submissions by default.
* Using the product never requires agreeing to model training.

## 2. What happens to a video

| Step | Where the file lives | How long |
|---|---|---|
| Recording / choosing a file | The user's browser only | Until they submit or leave the page |
| Quality check (`POST /api/videos`) | Private temp folder `backend/storage/tmp/` (not web-served) | Only while the check runs. Deleted when it ends, whether the video **passes, fails or errors** |
| Sign recognition (`POST /api/translate`), once a model exists | Private temp folder `backend/private_uploads/translation_inputs/` | Only while the recognizer runs, then deleted. Recognition is skipped entirely while no model is connected, so the video isn't sent a second time |

**What is kept** (metadata only, in PostgreSQL):

* `processing_activities`: status, input source, clip length, timing and reason codes.
* `translations`: the text result. `video_path` is always `NULL`.

**Not kept:** no video binaries in PostgreSQL, no public URLs, and no copy after processing.

**Safety nets:**

* Every code path deletes its temp file in a `finally` block.
* Temp files older than one hour (left by a crash) are swept on the next upload.

## 3. Consent

Before anything is sent, the user ticks a box agreeing to an automatic quality
check. The box states that the video is processed temporarily, deleted
straight after, and never used for training.

If a future feature genuinely needs to keep videos, it must:

* ask for **separate, optional, informed** consent;
* not limit the normal product when a user says no;
* document its purpose, retention period, and deletion route here before it ships.

## 4. Access control

* Videos are never served as static files.
* `video_submissions` rows created **before** this policy can be read only by:
  * their owner;
  * an administrator. Every view, stream, review or delete by an administrator is written to `video_access_log`.
* Any other user gets the same `404` as for a video that doesn't exist, so IDs can't be probed (tested).
* Owners can delete their own videos and translations at any time.
* No new `video_submissions` rows are created. The admin Video Submissions page only shows those older records.
* Quality-check jobs are visible only to the user who started them.

## 5. Records from before this policy

The database check on 2026-12-08 found:

* 0 `video_submissions` rows;
* 0 translations with a stored video;
* no files in `backend/storage/videos/`.

If any older stored videos appear, delete them only with the owner's or the
project lead's approval. Use the owner/admin delete endpoints, which remove both
the file and the row and log the action.
