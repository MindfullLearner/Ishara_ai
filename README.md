# ISHARA.AI — Pakistan Sign Language Communication Platform

React (Vite) frontend + FastAPI backend + PostgreSQL.

```
ishara-ai/
├── frontend/   React 19, Vite, React Router, Motion
├── backend/    FastAPI, SQLAlchemy, PostgreSQL, JWT auth
└── docs/       Design system notes
```

## 1. Backend setup (Windows PowerShell)

Prerequisites: Python 3.11+, PostgreSQL.

```powershell
# create an empty database first (psql or pgAdmin), e.g. ishara_ai
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
copy .env.example .env        # then open .env and fill in your values
python init_db.py             # ONLY for a brand-new, empty database
python create_admin.py        # creates your first admin account
uvicorn main:app --reload     # API on http://localhost:8000  (docs: /docs)
```

Run the tests (no database needed, they use in-memory SQLite):

```powershell
python -m pytest tests -q
```

`.env` values: `DATABASE_URL`, `JWT_SECRET_KEY`, `SMTP_EMAIL`, `SMTP_APP_PASSWORD`
(Gmail app password, needed for verification and reset emails), `FRONTEND_URL`,
`CORS_ORIGINS`. Optional: `AUTO_CREATE_TABLES` (create missing tables at startup, off
by default) and `GOOGLE_CLIENT_ID` (Google Sign-In). See `.env.example`.
`DATABASE_URL` may use either `postgresql+psycopg2://` or `postgresql+psycopg://`;
both drivers are in `requirements.txt`.

> **Existing database:** if your database already has users, skip `init_db.py`.
> The API never creates or changes tables on its own unless `AUTO_CREATE_TABLES=true`.

> **Warning:** do not run `alembic upgrade head` on a database that already has
> users. The included migration `20261112_01` drops and recreates the `users`
> table. For a fresh database use `python init_db.py` instead.

### Authentication and security notes

- Passwords: at least 8 characters with an uppercase letter, a lowercase letter, a number
  and a special character. Enforced by the API (`schemas.py`) and shown live in the UI
  (`frontend/src/utils/passwordPolicy.js`). Stored as Argon2id hashes. Existing accounts
  keep working; the rules apply when a password is set or changed.
- Sessions: 30-minute JWTs. Changing or resetting a password signs out every older session.
- Rate limits (per IP, in memory) on sign-in, sign-up, verification, password reset and
  Google sign-in. Use a shared store such as Redis if you run several API processes.
- Email links are built from `FRONTEND_URL`. With `APP_ENV=production` the API refuses to
  start if it is not a public `https://` address.

### Google Sign-In setup

1. Google Cloud Console → APIs & Services → OAuth consent screen: set the app name,
   support email and authorised domain; publish it (or add test users).
2. Credentials → Create credentials → OAuth client ID → **Web application**.
3. Authorised JavaScript origins: `http://localhost:3000` for development and your
   production `https://` origin. No redirect URI is needed (popup ID-token flow).
4. Put the client ID in `backend/.env` as `GOOGLE_CLIENT_ID=...` and restart the API.
   The client secret is not used and must never be put in the frontend.

The API verifies every Google ID token (signature, issuer, audience, expiry, one-time
nonce). An existing ISHARA account with the same email is linked only after its owner
enters the account password.

## 2. Frontend setup

Prerequisites: Node.js 20+.

```powershell
cd frontend
npm install
npm run dev                    # http://localhost:3000
npm test                       # unit tests
npm run build                  # production build
```

`.env.local` is already provided (see `.env.example`):

| Variable | Meaning |
|---|---|
| `VITE_API_BASE_URL` | Backend URL (default `http://localhost:8000`) |

If you expose the backend through ngrok, put the ngrok URL in `VITE_API_BASE_URL`
and add the frontend origin to `CORS_ORIGINS` in the backend `.env`.

## 3. Translation flow

1. The user records with the camera (Live Camera) or uploads a video (Upload Video).
2. The frontend sends the video to the server quality check (`POST /api/videos`).
   The video is deleted as soon as the check ends (pass, fail or error); only
   metadata is kept. User videos are never stored or used for training — see
   [`docs/VIDEO_PRIVACY.md`](docs/VIDEO_PRIVACY.md).
3. If the check passes, the frontend asks `GET /api/translate/status` and only
   calls `POST /api/translate` when a recognition model is connected.
4. If a PSL recognition model is connected, the backend validates the file, records
   a processing activity, runs the recognizer and saves English and Urdu text to the
   user's history (`GET /api/translations`).
5. If no model is connected (the current state), `POST /api/translate` answers
   `503` with code `RECOGNIZER_UNAVAILABLE` and saves nothing. The app says the
   video passed the quality check but sign recognition isn’t available yet; no
   made-up translation is ever shown or stored. A passed quality check is not a
   translation.

### Plugging in the real PSL model

`backend/recognizer.py` has no model yet: `is_available()` returns `False`.
Implement your pipeline in `recognize_video(video_path)` keeping the return format
`{"text_en": str, "text_ur": str, "confidence": float}`, set `MODEL_NAME`, and make
`is_available()` return `True`. There is no sample or demo recognizer.

## 4. API summary

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/signup`, `login`, `verify-email`, `forgot-password`, `reset-password`; `GET/PUT /api/auth/me`; `PATCH /api/auth/me/password` |
| Translation | `POST /api/translate`, `GET /api/translations`, `GET/DELETE /api/translations/{id}` |
| Admin | `/api/admin/users`, `psl-dictionary`, `knowledge-base`, `system-logs`, `processing-activity`, `dashboard/summary` |

## 5. Known limitations

- No PSL recognition model is connected, so videos are quality-checked (then
  deleted) but not translated yet.
- Google-only accounts have no ISHARA password until they set one in Profile or
  through "Forgot password".
- The profile settings page stores preferences in the browser only.
- Access tokens expire after 30 minutes and there is no refresh token.

## PSL greeting avatar (landing page)

The landing hero shows an interactive 3D avatar greeting visitors in two lines.
Until a real PSL signer's recording is imported and approved, it plays a clearly
marked placeholder wave ("Preview animation").

- How to record and import the signer's greeting, review checklist and how to
  mark lines as verified: [docs/PSL_AVATAR.md](docs/PSL_AVATAR.md)
- What a 3D artist must deliver for `avatar.glb`: [docs/AVATAR_SPEC.md](docs/AVATAR_SPEC.md)
