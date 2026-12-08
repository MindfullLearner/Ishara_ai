# ISHARA AI — Database Report

**Inspected:** 2026-12-08, against the project's live local PostgreSQL database.
**Method:** a read-only script (`SET TRANSACTION READ ONLY`, rolled back at the end)
that reads `information_schema` / `pg_catalog` and runs aggregate `COUNT(*)`
queries only. No row values, e-mail addresses, names, hashes, tokens or
credentials were read into this report. Nothing in the database was changed.

Every statement below is labelled with where it comes from:
**[DB]** live read-only inspection · **[CODE]** backend source in this repository ·
**[MIG]** Alembic migration files · **[GIT]** git history ·
**[UNVERIFIED]** could not be confirmed from any available evidence.

---

## A. Database overview

| Item | Value |
|---|---|
| Database name | `ishara_ai_db` **[DB]** |
| Engine / version | PostgreSQL 18.6 **[DB]** |
| Size on disk | ≈ 9 MB **[DB]** |
| Schema used | `public` only. No views, triggers or enum types. **[DB]** |
| Connection format | `DATABASE_URL=postgresql+psycopg://USER:PASSWORD@HOST:5432/DBNAME` (the psycopg 3 driver; `postgresql+psycopg2://` also works because both drivers are in `requirements.txt`). The live URL lives only in `backend/.env`. **[CODE]** |
| ORM | SQLAlchemy 2.x declarative models in `backend/models.py`; engine and session factory in `backend/database.py` (`pool_pre_ping=True`, `autoflush=False`). **[CODE]** |
| Access pattern | FastAPI dependency `get_db()` opens one `SessionLocal` per request. All queries go through the ORM; the only raw SQL is the `SELECT 1` health check. **[CODE]** |
| Migration system | Alembic (`backend/alembic.ini`, `backend/migrations/`). Online commands read `DATABASE_URL` from `backend/.env`; offline `--sql` uses a placeholder URL so SQL can be reviewed without a connection. **[CODE]** |
| Table creation at startup | Off by default. `Base.metadata.create_all()` runs only if `AUTO_CREATE_TABLES=true`, which is meant for a brand-new, empty database. **[CODE `main.py`]** |

---

## B. Complete table inventory

There are 10 tables in the database **[DB]**: 9 application tables defined in `models.py`, plus Alembic's `alembic_version`.

Conventions used in the tables below:
- `varchar(n)` = `character varying(n)`.
- `timestamptz` = `timestamp with time zone`.
- "PK index" = the index PostgreSQL creates automatically for the primary key.

### 1. `users` — accounts (people and admins)

| Column | Type | Null | Default |
|---|---|---|---|
| id | integer | NO | `nextval('users_id_seq')` |
| full_name | varchar(100) | NO | — |
| email | varchar(254) | NO | — |
| password_hash | varchar(255) | YES | — |
| role | varchar(20) | NO | `'user'` |
| is_verified | boolean | NO | `false` |
| verification_token_hash | varchar(255) | YES | — |
| verification_token_expires | timestamptz | YES | — |
| reset_token_hash | varchar(255) | YES | — |
| reset_token_expires | timestamptz | YES | — |
| failed_login_attempts | integer | NO | `0` |
| locked_until | timestamptz | YES | — |
| created_at | timestamptz | NO | `now()` |
| status | varchar(20) | NO | `'active'` |
| pending_email | varchar(254) | YES | — |
| pending_email_token_hash | varchar(255) | YES | — |
| pending_email_token_expires | timestamptz | YES | — |
| pending_email_token_sent_at | timestamptz | YES | — |
| google_sub | varchar(255) | YES | — |

- **Primary key:** `users_pkey (id)`.
- **Check constraints:**
  - `ck_users_role`: `role IN ('user','admin')`.
  - `ck_users_status`: `status IN ('active','pending','suspended')`.
- **Unique indexes:**
  - `ix_users_email (email)`.
  - `uq_users_email_lower (lower(email))`, which makes e-mail unique regardless of letter case.
  - `uq_users_google_sub (google_sub)`.
  - `uq_users_pending_email_lower (lower(pending_email)) WHERE pending_email IS NOT NULL`.
- **Other indexes:** `ix_users_id (id)`.
- **Foreign keys:** none (other tables reference this one).
- **Note:** `pending_email_token_sent_at` exists in the database but not in `models.py`. The application never reads or writes it. It is nullable, so it is harmless. **[DB + CODE]**

### 2. `system_logs` — application event log shown on the admin "System logs" page

| Column | Type | Null | Default |
|---|---|---|---|
| id | integer | NO | `nextval('system_logs_id_seq')` |
| severity | varchar(20) | NO | — |
| event | varchar(255) | NO | — |
| source | varchar(100) | NO | — |
| request_id | varchar(100) | YES | — |
| details | text | NO | — |
| timestamp | timestamptz | NO | `now()` |

- **Primary key:** `system_logs_pkey (id)`.
- **Indexes:** `ix_system_logs_id`, `ix_system_logs_severity`, `ix_system_logs_timestamp`.
- **Foreign keys:** none. User references are written into `details` as text, such as "User ID 7", never as e-mail addresses. **[CODE]**

### 3. `psl_dictionary` — Pakistan Sign Language dictionary entries (admin-managed)

| Column | Type | Null | Default |
|---|---|---|---|
| id | integer | NO | `nextval('psl_dictionary_id_seq')` |
| word | varchar(150) | NO | — |
| description | text | YES | — |
| category | varchar(100) | NO | — |
| video_url | varchar(500) | YES | — |
| image_url | varchar(500) | YES | — |
| created_at | timestamptz | NO | `now()` |
| updated_at | timestamptz | NO | `now()` (also updated by the ORM on change) |
| status | varchar(20) | NO | `'draft'` |

- **Primary key:** `psl_dictionary_pkey (id)`.
- **Check constraint:** `ck_psl_dictionary_status`: `status IN ('draft','reviewed')`.
- **Indexes:** `ix_psl_dictionary_id`, `ix_psl_dictionary_word`, `ix_psl_dictionary_category`.
- **Foreign keys:** none.

### 4. `knowledge_articles` — help/knowledge-base articles (admin-managed)

| Column | Type | Null | Default |
|---|---|---|---|
| id | integer | NO | `nextval('knowledge_articles_id_seq')` |
| title | varchar(200) | NO | — |
| content | text | NO | — |
| category | varchar(100) | NO | — |
| author_id | integer | YES | — |
| status | varchar(20) | NO | `'draft'` |
| created_at | timestamptz | NO | `now()` |
| updated_at | timestamptz | NO | `now()` |

- **Primary key:** `knowledge_articles_pkey (id)`.
- **Foreign key:** `author_id → users(id) ON DELETE SET NULL`.
- **Check constraint:** `ck_knowledge_articles_status`: `status IN ('draft','published')`.
- **Indexes:** `ix_knowledge_articles_id`, `ix_knowledge_articles_category`, `ix_knowledge_articles_status`.

### 5. `processing_activities` — one row per processing request (admin "Processing activity" page)

| Column | Type | Null | Default |
|---|---|---|---|
| id | integer | NO | `nextval('processing_activities_id_seq')` |
| request_id | varchar(50) | NO | — |
| user_id | integer | YES | — |
| input_source | varchar(20) | NO | — |
| output_type | varchar(50) | NO | `'psl_avatar_video'` |
| status | varchar(20) | NO | `'pending'` |
| clip_duration_seconds | integer | YES | — |
| processing_time_seconds | double precision | YES | — |
| error_message | text | YES | — |
| created_at | timestamptz | NO | `now()` |
| completed_at | timestamptz | YES | — |

- **Primary key:** `processing_activities_pkey (id)`.
- **Foreign key:** `user_id → users(id) ON DELETE SET NULL`.
- **Check constraints:**
  - `ck_processing_input_source`: `input_source IN ('camera','upload')`.
  - `ck_processing_status`: `status IN ('pending','processing','completed','failed')`.
- **Unique index:** `ix_processing_activities_request_id (request_id)`.
- **Other indexes:** `ix_processing_activities_id`, `_user_id`, `_status`, `_created_at`.

### 6. `translations` — saved recognition results (user translation history)

| Column | Type | Null | Default |
|---|---|---|---|
| id | integer | NO | `nextval('translations_id_seq')` |
| request_id | varchar(50) | NO | — |
| user_id | integer | NO | — |
| activity_id | integer | YES | — |
| input_source | varchar(20) | NO | — |
| original_filename | varchar(255) | YES | — |
| video_path | varchar(500) | YES | — |
| text_en | text | NO | — |
| text_ur | text | NO | — |
| confidence | double precision | YES | — |
| model_name | varchar(100) | NO | — |
| created_at | timestamptz | NO | `now()` |

- **Primary key:** `translations_pkey (id)`.
- **Foreign keys:**
  - `user_id → users(id) ON DELETE CASCADE`.
  - `activity_id → processing_activities(id) ON DELETE SET NULL`.
- **Indexes:** `ix_translations_id`, `_request_id`, `_user_id`, `_created_at`.
- **Note:** `video_path` is kept for compatibility. The current code always writes `NULL`, because the input video is deleted once recognition ends (see section F). **[CODE `main.py`]**

### 7. `video_submissions` — metadata for videos that were kept in private file storage (legacy; see section F)

| Column | Type | Null | Default |
|---|---|---|---|
| id | integer | NO | `nextval('video_submissions_id_seq')` |
| user_id | integer | NO | — |
| file_key | varchar(200) | NO | — |
| file_ext | varchar(10) | NO | — |
| size_bytes | bigint | NO | — |
| duration_seconds | double precision | YES | — |
| width | integer | YES | — |
| height | integer | YES | — |
| quality_score | double precision | YES | — |
| quality_check | json | YES | — |
| status | varchar(20) | NO | `'accepted'` |
| source | varchar(20) | NO | — |
| original_filename | varchar(255) | YES | — |
| consent_given | boolean | NO | — |
| consent_at | timestamptz | YES | — |
| created_at | timestamptz | NO | `now()` |
| reviewed_by | integer | YES | — |
| reviewed_at | timestamptz | YES | — |
| notes | text | YES | — |

- **Primary key:** `video_submissions_pkey (id)`.
- **Foreign keys:**
  - `user_id → users(id) ON DELETE CASCADE`.
  - `reviewed_by → users(id) ON DELETE SET NULL`.
- **Unique:** `video_submissions_file_key_key (file_key)`.
- **Check constraints:**
  - `ck_video_submissions_status`: `status IN ('accepted','under_review','approved','rejected')`.
  - `ck_video_submissions_source`: `source IN ('camera','upload')`.
- **Indexes:** `ix_video_submissions_id`, `_user_id`, `_status`, `_created_at`.

### 8. `video_access_log` — audit trail of who viewed, streamed, reviewed or deleted a stored video

| Column | Type | Null | Default |
|---|---|---|---|
| id | integer | NO | `nextval('video_access_log_id_seq')` |
| submission_id | integer | YES | — |
| actor_id | integer | YES | — |
| actor_role | varchar(20) | YES | — |
| action | varchar(30) | NO | — |
| details | text | YES | — |
| created_at | timestamptz | NO | `now()` |

- **Primary key:** `video_access_log_pkey (id)`.
- **Foreign keys:**
  - `submission_id → video_submissions(id) ON DELETE SET NULL`.
  - `actor_id → users(id) ON DELETE SET NULL`.
- **Indexes:** `ix_video_access_log_id`, `_submission_id`, `_actor_id`, `_created_at`.

### 9. `google_auth_nonces` — one-time nonces for Google Sign-In (replay protection)

| Column | Type | Null | Default |
|---|---|---|---|
| nonce_hash | varchar(64) | NO | — |
| expires_at | timestamptz | NO | — |
| consumed_at | timestamptz | YES | — |
| created_at | timestamptz | NO | `now()` |

- **Primary key:** `pk_google_auth_nonces (nonce_hash)`. Only a SHA-256 hash of each nonce is stored. **[CODE `google_auth.py`]**
- **Index:** `ix_google_auth_nonces_expires_at (expires_at)`.
- **Foreign keys:** none.
- **Note:** the database columns are `timestamptz`, while `models.py` declares `DateTime(timezone=False)`. The app compares against UTC; 4 nonces in the table are marked consumed, so sign-ins have completed against it. No functional issue has been observed. It is listed under outstanding issues. **[DB + CODE]**

### 10. `alembic_version` — Alembic bookkeeping

| Column | Type | Null | Default |
|---|---|---|---|
| version_num | varchar(32) | NO | — |

- **Primary key:** `alembic_version_pkc (version_num)`. It holds 1 row (see section E). **[DB]**

---

## C. Entity relationships

All relationships are **one-to-many**, enforced by foreign keys **[DB]**. There are no one-to-one or many-to-many relationships, and no join tables.

| Parent | Child (FK column) | On delete of parent |
|---|---|---|
| users | translations.user_id | **CASCADE**: the user's translation history is deleted with the account |
| users | video_submissions.user_id | **CASCADE**: the user's video metadata rows are deleted with the account |
| users | video_submissions.reviewed_by | SET NULL |
| users | video_access_log.actor_id | SET NULL (the audit row is kept) |
| users | knowledge_articles.author_id | SET NULL (the article is kept) |
| users | processing_activities.user_id | SET NULL (the activity record is kept) |
| processing_activities | translations.activity_id | SET NULL |
| video_submissions | video_access_log.submission_id | SET NULL (the audit row is kept) |

These tables have **no foreign keys** and stand alone: `system_logs`, `psl_dictionary`, `google_auth_nonces`, `alembic_version`.

A database `CASCADE` removes metadata rows only. Files on disk are removed by application code: the owner/admin delete endpoints in `videos.py` delete the file before the row. **[CODE]**

```mermaid
erDiagram
    users ||--o{ translations : "user_id (CASCADE)"
    users ||--o{ video_submissions : "user_id (CASCADE)"
    users |o--o{ video_submissions : "reviewed_by (SET NULL)"
    users |o--o{ video_access_log : "actor_id (SET NULL)"
    users |o--o{ knowledge_articles : "author_id (SET NULL)"
    users |o--o{ processing_activities : "user_id (SET NULL)"
    processing_activities |o--o{ translations : "activity_id (SET NULL)"
    video_submissions |o--o{ video_access_log : "submission_id (SET NULL)"

    users { int id PK
            varchar email UK
            varchar password_hash
            varchar google_sub UK
            varchar role
            varchar status }
    translations { int id PK
                   int user_id FK
                   int activity_id FK
                   text text_en
                   text text_ur
                   varchar model_name }
    processing_activities { int id PK
                            varchar request_id UK
                            int user_id FK
                            varchar status }
    video_submissions { int id PK
                        int user_id FK
                        int reviewed_by FK
                        varchar file_key UK
                        varchar status }
    video_access_log { int id PK
                       int submission_id FK
                       int actor_id FK
                       varchar action }
    knowledge_articles { int id PK
                         int author_id FK
                         varchar status }
    psl_dictionary { int id PK
                     varchar word
                     varchar status }
    system_logs { int id PK
                  varchar severity
                  timestamptz timestamp }
    google_auth_nonces { varchar nonce_hash PK
                         timestamptz expires_at }
```

---

## D. Existing database records (aggregate counts only) [DB]

| Table | Rows |
|---|---:|
| users | 12 |
| system_logs | 75 |
| google_auth_nonces | 99 |
| alembic_version | 1 |
| psl_dictionary | 0 |
| knowledge_articles | 0 |
| processing_activities | 0 |
| translations | 0 |
| video_submissions | 0 |
| video_access_log | 0 |
| **Total** | **187** |

**Users (12)**

| Breakdown | Count |
|---|---:|
| role = admin, status = active | 1 |
| role = user, status = active | 11 |
| status pending / suspended | 0 |
| e-mail verified / unverified | 7 / 5 |
| has an ISHARA password / no password (Google-only) | 10 / 2 |
| linked to a Google account (`google_sub` set) | 3 |
| outstanding verification tokens | 5 |
| outstanding password-reset tokens | 1 |
| pending e-mail changes | 0 |
| accounts with ≥1 failed login attempt | 2 |
| accounts locked right now | 0 |
| password hash scheme | argon2id (all 10) |

**Other tables**

- **Authentication records:** `google_auth_nonces` has 99 rows. 4 were consumed and 97 have expired; they are never reused. There is no separate sessions table, because sessions are stateless JWTs (see section G).
- **System logs:** 75 rows: 57 INFO, 9 WARN, 9 ERROR.
- **Video metadata:** `video_submissions` has 0 rows and `video_access_log` has 0 rows.
- **Translations:** 0 rows, so none has a `video_path` and none has a model name.
- **Processing activities:** 0 rows (no pending, processing, completed or failed).
- **Dictionary and knowledge base:** `psl_dictionary` 0 and `knowledge_articles` 0. Admin content has not been entered yet.

**Video files on disk:**
- `backend/storage/videos`, `backend/storage/tmp`, `backend/private_uploads/translation_inputs` and `backend/uploads/{videos,images}` all contain **0 files**.
- This was checked by file count only, without opening any file. **[DB-time check of the file system]**

---

## E. Database changes and migration history

### E.1 Migrations in this repository [MIG]

The chain is `20261112_01 → 20261206_02 → 20261206_03` (head).

| Revision | File | What it does |
|---|---|---|
| `20261112_01` | `20261112_01_expand_legacy_users_for_email_auth.py` | **Empty baseline (no schema changes).** Its docstring records that an earlier version dropped and recreated `users`; that was neutralised so running it cannot delete accounts. |
| `20261206_02` | `20261206_02_add_pending_email_change.py` | Adds three **nullable** columns to `users`: `pending_email`, `pending_email_token_hash`, `pending_email_token_expires`. Each is added only if it is missing. |
| `20261206_03` | `20261206_03_add_video_submissions.py` | Creates the `video_submissions` and `video_access_log` tables and their indexes, but only if they don't exist. It is additive: no existing table is touched. |

`backend/migrations/review/20261112_01_expand_legacy_users.sql` is an offline SQL rendering of the **old, pre-neutralisation** baseline. It is a review artefact only and **must not be run**: it alters `users` and references the legacy columns `username` and `sequence_hash`, which don't exist in the current database.

### E.2 What the live database records [DB]

- `alembic_version.version_num` = **`adpt_20261118_05`**.
- That revision ID is **not** in this repository's migration folder. It is not anywhere in this repository's git history (all 34 commits), and not on any branch of the GitHub repository (checked with `git grep` on every remote branch). **[GIT]**
- So the live database was last stamped by a migration chain that is not part of this project, probably an earlier version of the project. **[UNVERIFIED as to its origin]**

### E.3 Schema vs. this repository's migrations

| Object in the live DB | Covered by a repo migration? |
|---|---|
| `users.pending_email`, `_token_hash`, `_token_expires` | Yes: `20261206_02` |
| `users.pending_email_token_sent_at` | **No.** Not in any repo migration and not in `models.py`. **[UNVERIFIED origin]** |
| unique index `uq_users_pending_email_lower` | **No.** Not in any repo migration (the model doesn't declare it either). **[UNVERIFIED origin]** |
| `video_submissions`, `video_access_log` | Yes: `20261206_03`, with matching columns, constraints and indexes |
| `users.google_sub`, `uq_users_google_sub`, `google_auth_nonces` | **No repo migration.** `models.py` notes these "already exist in the live DB". **[UNVERIFIED origin]** |
| `users`, `system_logs`, `psl_dictionary`, `knowledge_articles`, `processing_activities`, `translations` | Pre-date the baseline (the baseline is empty by design) |

**How** the `20261206_02` and `20261206_03` objects reached the live database cannot be confirmed: Alembic records the foreign revision `adpt_20261118_05`, not `20261206_03`. Their presence and exact shape are verified; their application path is **[UNVERIFIED]**.

### E.4 Changes made during the current development work [GIT + CODE]

**No schema change, migration, `ALTER`, `CREATE`, `DROP` or data change was made to the live database during the current work.**

The work that affects the database is application behaviour only:
- `users.has_password` is a Python property derived from `password_hash`, **not a column** (commit 9c913b5).
- New video handling (commit d1f4d76): a passed quality check **no longer creates a `video_submissions` row**, and new translations store `video_path = NULL`. The tables remain, so existing admin and owner endpoints keep working on any legacy rows (there are 0).
- `main.py` only creates tables when `AUTO_CREATE_TABLES=true`. It is off for this database.

### E.5 Original vs. current schema

The repository starts from a zip baseline (commit 6c5fdf1, 2026-12-07) that already contained all three migrations and the current table set. **No earlier schema snapshot is available.** Any "original vs current" difference beyond what is listed in E.3 is therefore **[UNVERIFIED]**.

---

## F. Video storage and recognition status [CODE + DB]

| Question | Answer |
|---|---|
| Are video binaries stored in PostgreSQL? | **No.** No table has a `bytea`/BLOB column. Videos are only ever files on disk. |
| Where do videos go? | The quality check writes to `backend/storage/tmp/` (a private folder, not served over HTTP). Recognition input goes to `backend/private_uploads/translation_inputs/` (private, not served). |
| How long are they kept? | **Temporarily only.** The file is deleted as soon as the quality check ends: on pass, on fail, and in a `finally` block on crash or cancel. Recognition input is deleted in a `finally` block when recognition ends. On every upload, temp files older than 1 hour are swept (`sweep_stale_temp_files`). |
| Which metadata is stored? | Nothing is stored for new uploads. Quality-check job state (pass/fail, reasons, duration, size) is held **in memory** for the polling request and purged; no DB row is written. `system_logs` records an event line ("Video passed quality check… File deleted after the check.") with a numeric user ID, not the video. |
| How are videos linked to users? | An in-memory job is bound to the uploading user's ID; another user's job ID returns 404. Legacy `video_submissions.user_id` (FK to users, CASCADE) links any old rows, and owner endpoints filter by `user_id == current user` (verified live: other users' IDs return 404). |
| Legacy stored videos | `video_submissions` = 0 rows and `backend/storage/videos/` = 0 files. The owner-delete and admin-delete endpoints remain, and remove file plus row. |
| Recognition model | **Not integrated.** `backend/recognizer.py` has `is_available() = False` and `MODEL_NAME = "none"`. `POST /api/translate` returns **503 `RECOGNIZER_UNAVAILABLE` before storing anything**. `GET /api/translate/status` → `{"available": false}`. |
| Sample/placeholder results stored? | **No.** The sample recognizer was removed in commit d1f4d76, and `translations` holds 0 rows. A test (`test_app_has_no_sample_recognizer`) guards against it coming back. |
| Are user videos used for training? | **No.** There is no training, fine-tuning, dataset-export or collection code in the repository. Consent text says videos are "deleted straight after, and never used to train AI models". The policy is documented in `docs/VIDEO_PRIVACY.md`. |
| Public `/uploads` mount | `backend/uploads/` is served statically, but only admin-uploaded **PSL dictionary media** is written there (endpoint protected by `require_admin`). User videos never go there. It holds 0 files. |

**Policy compliance:** the no-training / no-retention policy **is enforced in code** and covered by tests:
- `test_passing_video_is_deleted_after_check`
- `test_temp_file_is_deleted_when_check_crashes`
- `test_stale_temp_files_are_swept`
- `test_status_reports_no_retention_and_no_training`
- the translation-input deletion tests

A live API run also confirmed an empty temp folder and no DB rows after an upload.

**Residual risk (recommendation):** the `video_submissions` table and its admin review endpoints still exist for legacy rows. If a future feature ever needs to keep videos, it must use a **separate, optional, revocable consent** that is never a condition of using ISHARA. No such feature exists today.

---

## G. Database security [CODE + DB]

| Area | Implementation |
|---|---|
| Password hashing | `pwdlib` `PasswordHash.recommended()` uses **Argon2id**. The live DB confirms all 10 stored passwords use `argon2id`. Plaintext passwords are never stored or logged. |
| Google-only accounts | `password_hash` is NULL. `has_password` is derived, not stored. These users can set a first password only while signed in with a verified account. |
| Email verification / reset / email-change tokens | Generated with `secrets.token_urlsafe(32)`. Only the **SHA-256 hash** is stored (`*_token_hash`), together with an expiry (`*_token_expires`). The raw token exists only in the e-mail link. |
| Google Sign-In nonces | Only the SHA-256 `nonce_hash` is stored. Each nonce is single-use (`consumed_at`) and expires. |
| Sessions | Stateless JWT (PyJWT, 30-minute expiry, audience `ishara-api`). A `pwv` claim is derived from the password hash, so changing a password invalidates all older tokens. Tokens are not stored in the DB. |
| Brute-force protection | `failed_login_attempts` and `locked_until` columns, plus the in-process rate limiter (`rate_limit.py`). |
| Access control | `get_current_user` / `require_admin` dependencies. `role` is restricted by a CHECK constraint to `user`/`admin`. User-owned rows are always filtered by `user_id == current user`. Admin-only endpoints use `require_admin`. |
| Sensitive data handling | API response schemas (`schemas.py`, `videos.serialize`) contain no `password_hash`, token-hash, `file_key` or `video_path` fields. System logs reference users by numeric ID. |
| Secrets | `DATABASE_URL`, `JWT_SECRET_KEY`, the SMTP credentials and `GOOGLE_CLIENT_ID` are read from `backend/.env`, which is git-ignored and was never committed (all 34 commits checked). `APP_ENV=production` refuses to start with weak settings. |
| Backups | The repository has **no automated backup**. The recommended manual, non-destructive approach is in section H. |

---

## H. Database setup and restoration

> **Never** run `init_db.py`, `scripts/seed_dev_users.py`, `alembic downgrade`,
> the `migrations/review/*.sql` file, `DROP`, `TRUNCATE` or any reset against the
> existing `ishara_ai_db` database.

### H.1 Connecting to the EXISTING database (normal case)

1. Install PostgreSQL (18.x is in use) and make sure the service is running.
2. In `backend/.env`, set
   `DATABASE_URL=postgresql+psycopg://<user>:<password>@localhost:5432/ishara_ai_db`.
   Keep `AUTO_CREATE_TABLES` unset or `false`.
3. Install the backend:
   ```powershell
   cd backend
   python -m venv .venv
   .\.venv\Scripts\python -m pip install -r requirements.txt
   ```
4. Check the connection (read-only):
   ```powershell
   .\.venv\Scripts\python scripts\inspect_db.py
   ```
   It opens a `READ ONLY` transaction and prints the table list and model/DB differences, never credentials.
5. Start the API:
   ```powershell
   .\.venv\Scripts\python -m uvicorn main:app --host 127.0.0.1 --port 8000
   ```
6. **Do not run any `alembic upgrade` / `stamp` here.** The live database is stamped `adpt_20261118_05`, which this repository doesn't know, so Alembic commands will fail or mis-stamp. The schema already matches `models.py`.

### H.2 Creating a FRESH database (a new machine with no data)

1. Create an empty database:
   ```powershell
   psql -U postgres -c "CREATE DATABASE ishara_ai_db;"
   ```
2. Point `DATABASE_URL` at it, and set `AUTO_CREATE_TABLES=true` **for the first start only**.
3. Start the backend once. `Base.metadata.create_all()` creates all 9 application tables from `models.py`, with their constraints and indexes.
4. Stop it, set `AUTO_CREATE_TABLES=false`, then record the migration head without running any DDL:
   ```powershell
   .\.venv\Scripts\alembic stamp head
   ```
5. Create the first admin with `python create_admin.py`. It prompts for details; never put real passwords in files.

`create_all` builds the schema from `models.py`, so a fresh database will **not** have `pending_email_token_sent_at` or `uq_users_pending_email_lower`. The app doesn't use either.

### H.3 Backup and restore (non-destructive)

- **Backup:**
  ```powershell
  pg_dump -U <user> -Fc -f ishara_ai_db.backup ishara_ai_db
  ```
  The dump contains personal data. Keep it out of git (`*.backup`, `*.dump` and `*.sql.gz` are git-ignored) and store it encrypted.
- **Restore into a NEW, empty database only:**
  ```powershell
  createdb ishara_ai_restore
  pg_restore -U <user> -d ishara_ai_restore ishara_ai_db.backup
  ```
  Never restore over the live database.

---

## I. Final database summary

| Item | Value |
|---|---|
| Tables | **10** (9 application + `alembic_version`) |
| Total rows | **187**: users 12 · system_logs 75 · google_auth_nonces 99 · alembic_version 1 · all others 0 |
| Accounts | 12 (1 admin, 11 users; all active; 7 verified; 3 Google-linked; 2 Google-only) |
| Video rows / files | 0 / 0 |
| Translations | 0 (no fabricated results) |
| Key relationships | `users` is the parent of 5 FKs. CASCADE: `translations`, `video_submissions`. SET NULL: everything else. |
| Schema changes in this work | **None** to the database. Behaviour only: videos are deleted after the check and nothing is retained. |

**Outstanding database issues**
1. **Alembic is out of step.** The DB is stamped `adpt_20261118_05`, which is unknown to this repository, so Alembic commands must not be run against it. A safe fix, once you have reviewed and approved it, is to stamp the DB to `20261206_03`. That changes **only** the one row in `alembic_version`, after which future migrations work normally.
2. **Minor drift between the DB and `models.py`:**
   - `users.pending_email_token_sent_at` and `uq_users_pending_email_lower` exist only in the DB.
   - `google_auth_nonces` timestamps are `timestamptz` in the DB but naive in the model.
   - No functional impact was observed, and the whole test suite passes.
3. **`google_sub` and `google_auth_nonces` have no repository migration.** A fresh DB gets them only through `create_all`.
4. **97 expired Google nonces accumulate.** They are harmless, but a periodic cleanup (`DELETE … WHERE expires_at < now() - interval '1 day'`) could be added later. It was **not** run, because no deletes are allowed.
5. **No automated backups** are configured.

**Current limitations**
- The PSL dictionary and knowledge base are empty.
- There is no recognition model, so `translations` stays empty until one is connected.
- The video quality worker (MediaPipe, Python 3.12, `.venv-quality`) isn't installed on this machine, so live checks report `CHECK_UNAVAILABLE`, and the video is still deleted.
