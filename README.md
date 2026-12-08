# ISHARA AI — Pakistan Sign Language Communication Platform

## 1. Project overview

ISHARA AI is a web platform for Deaf and hard-of-hearing people. Users ask their query **in sign language**, either by recording with the camera (**Live Camera**) or by uploading a video (**Upload Video**). The video passes through an automatic quality check (framing, lighting, hands in view, length). Results will later be returned as text and, in a future phase, as signed (avatar) output.

| Area | What it includes |
|---|---|
| Public site | Landing page, sign up, sign in (e-mail + password or Google), e-mail verification, forgot/reset password |
| User dashboard | Home, Live Camera, Upload Video, Translation history, Profile settings (details, password, preferences) |
| Admin dashboard | Overview, Users, PSL dictionary, Knowledge base, System logs, Processing activity, Video submissions, Admin profile |

**Stack:**
- `frontend/`: React 19 + Vite, React Router, Motion, MediaPipe (live hand tracking in the browser).
- `backend/`: FastAPI, SQLAlchemy 2, PostgreSQL, Argon2id passwords, JWT sessions, Gmail SMTP, Google Identity Services.

**Privacy:** user videos are checked from a temporary file and **deleted straight after**. They are never stored and never used to train AI models. See [`docs/VIDEO_PRIVACY.md`](docs/VIDEO_PRIVACY.md).

## 2. Prerequisites

| Tool | Version used | Notes |
|---|---|---|
| Python | 3.13 (3.11+ works) | backend |
| Node.js | 20+ (tested on 26) | frontend |
| PostgreSQL | 18 (14+ works) | the database `ishara_ai_db` |
| VS Code | any recent | recommended extensions: Python, ESLint |
| Optional: Python 3.12 | — | only for the MediaPipe video-quality worker (`.venv-quality`); without it, checks report "check unavailable" |

## 3. Folder structure

```
ISHARA_AI_FINAL/
├── backend/                 FastAPI app
│   ├── main.py              API (auth, admin, translation)
│   ├── videos.py            video quality-check API (temp files, deleted after the check)
│   ├── recognizer.py        PSL recognition entry point (no model connected yet)
│   ├── models.py            SQLAlchemy models (database schema)
│   ├── database.py          engine/session (reads DATABASE_URL from backend/.env)
│   ├── google_auth.py       Google Sign-In verification
│   ├── quality/             server-side quality check + MediaPipe worker
│   ├── migrations/          Alembic (see database/DATABASE_REPORT.md before using)
│   ├── scripts/             inspect_db.py (read-only DB check), check_smtp.py
│   ├── tests/               pytest suite (in-memory SQLite, no real DB needed)
│   ├── requirements.txt     runtime dependencies (+ requirements-dev.txt for tests)
│   └── .env.example         template → copy to .env
├── frontend/                React app
│   ├── src/                 pages, components, styles, API clients
│   ├── public/              static assets (landing footage, avatar, brand, MediaPipe models)
│   ├── package.json
│   └── .env.example / .env.local.example   template → copy to .env.local
├── config/quality-criteria.json   thresholds shared by frontend and backend
├── database/DATABASE_REPORT.md    full database documentation
└── docs/                          privacy policy, design system, avatar notes
```

## 4. Environment variables

The real values live **only** in `backend/.env` and `frontend/.env.local`. Both are git-ignored and must never be committed or shared. To create them from the templates:

```powershell
copy backend\.env.example backend\.env
copy frontend\.env.local.example frontend\.env.local
```

**`backend/.env`**

| Variable | Required | Meaning |
|---|---|---|
| `DATABASE_URL` | yes | `postgresql+psycopg://USER:PASSWORD@localhost:5432/ishara_ai_db` |
| `JWT_SECRET_KEY` | yes | long random string used to sign sessions (don't rotate it without reason: everyone gets signed out) |
| `SMTP_EMAIL`, `SMTP_APP_PASSWORD` | yes for e-mails | Gmail address and **app password** (verification, reset and e-mail-change mails) |
| `SMTP_SERVER`, `SMTP_PORT` | yes for e-mails | `smtp.gmail.com`, `587` |
| `FRONTEND_URL` | yes | `http://localhost:3000`; every e-mail link is built from it |
| `GOOGLE_CLIENT_ID` | optional | Google OAuth **Web** client ID; leave empty to hide the Google button |
| `CORS_ORIGINS` | optional | default `http://localhost:3000,http://127.0.0.1:3000` |
| `APP_ENV` | optional | `development` (default) or `production` (strict checks) |
| `AUTO_CREATE_TABLES` | optional | `true` **only** for a brand-new empty database (see §5) |

**`frontend/.env.local`**

| Variable | Meaning |
|---|---|
| `VITE_API_BASE_URL` | backend address, `http://localhost:8000` |

## 5. PostgreSQL setup

See [`database/DATABASE_REPORT.md`](database/DATABASE_REPORT.md) §H for full details.

**Using the existing database (normal case).** Make sure the PostgreSQL service is running and `DATABASE_URL` points to `ishara_ai_db`. Nothing else is needed: the tables already exist.

To check the connection without changing anything:

```powershell
cd backend
.\.venv\Scripts\python scripts\inspect_db.py
```

**A brand-new, empty database (another machine):**
1. Create it with `psql -U postgres -c "CREATE DATABASE ishara_ai_db;"`.
2. Set `AUTO_CREATE_TABLES=true` and start the backend once. This creates all tables.
3. Set it back to `false`.
4. Run `.\.venv\Scripts\alembic stamp head`.
5. Run `.\.venv\Scripts\python create_admin.py`.

> **Never** run `init_db.py`, `scripts/seed_dev_users.py`, `alembic upgrade` / `downgrade`,
> `migrations/review/*.sql`, `DROP`, `TRUNCATE` or any reset against the existing database.
> It is stamped with an Alembic revision that this repository does not contain (see the report, §E).

## 6. Backend: install and start

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements-dev.txt
.\.venv\Scripts\python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

- The API runs on <http://localhost:8000>, and the interactive docs on <http://localhost:8000/docs> (development only).
- To run the tests (in-memory SQLite; the real database is never touched):

```powershell
.\.venv\Scripts\python -m pytest tests -q
```

## 7. Frontend: install and start

```powershell
cd frontend
npm install
npm run dev
```

- The app runs on <http://localhost:3000>.
- Other commands: `npm test` (unit tests) and `npm run build` (production build in `dist/`).

## 8. Google Sign-In configuration

1. In Google Cloud Console, open **APIs & Services → Credentials → Create credentials → OAuth client ID → Web application**.
2. Under **Authorised JavaScript origins**, add **both** `http://localhost` and `http://localhost:3000`. Add your `https://` origin for production. No redirect URI is needed, because the popup ID-token flow is used.
3. Configure the OAuth consent screen. While the app is in "Testing" mode, add your test users there.
4. Put the client ID in `backend/.env` as `GOOGLE_CLIENT_ID=...` and restart the backend. The client secret is **not** used, and never goes in the frontend.

The backend verifies every Google ID token: signature, issuer, audience, expiry, and a one-time nonce. An existing ISHARA account with the same e-mail is linked only after its owner enters the account password. Google-only accounts can set an ISHARA password later in **Profile → Set a password**.

## 9. SMTP (e-mail) configuration

- Use a Gmail account with 2-Step Verification turned on, and create an **App password** (Google Account → Security → App passwords).
- Put the address in `SMTP_EMAIL` and the 16-character app password in `SMTP_APP_PASSWORD`.
- Test the connection without sending mail:

```powershell
cd backend
.\.venv\Scripts\python scripts\check_smtp.py
```

## 10. Running in VS Code

1. **File → Open Folder…** and choose the project folder (`ISHARA_AI_FINAL`).
2. Open two terminals (**Terminal → New Terminal**, then the split button).
   - **Terminal 1, backend:**
     ```powershell
     cd backend
     .\.venv\Scripts\python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
     ```
   - **Terminal 2, frontend:**
     ```powershell
     cd frontend
     npm run dev
     ```
3. Open <http://localhost:3000>.
4. For Python IntelliSense, choose the interpreter `backend\.venv\Scripts\python.exe` (Ctrl+Shift+P → *Python: Select Interpreter*).

On the first run in a fresh copy, create `backend\.venv` and install the dependencies (see §6), and run `npm install` in `frontend` (see §7).

## 11. Checking that the frontend and backend are connected

- <http://localhost:8000/api/health> should return `{"status":"healthy","database":"connected"}`.
- <http://localhost:8000/api/translate/status> answers `401 Authentication required` when you aren't signed in, which shows the API is up.
- In the app, sign in. The dashboard loads your name, so the frontend is reaching the backend with a valid session.
- If the browser console shows CORS errors, check that `CORS_ORIGINS` (backend) contains `http://localhost:3000` and that `VITE_API_BASE_URL` (frontend) is `http://localhost:8000`.

## 12. Known limitations

- **No PSL recognition model is connected yet.**
  - Videos are quality-checked and then deleted, but not translated.
  - `POST /api/translate` answers `503 RECOGNIZER_UNAVAILABLE` and saves nothing, and the app says so honestly. No sample or made-up translation is ever shown or stored.
  - To plug a model in, see the docstring in `backend/recognizer.py`.
- **The server video-quality worker (MediaPipe) needs Python 3.12 and `backend/.venv-quality`.** Until that is installed, uploaded videos get the result "the quality check isn't running", and the video is still deleted.
- **Sign-language output** (the avatar answering in PSL) is a future phase.
- **Admin content is empty:** the PSL dictionary and knowledge base have no entries yet.
- **Sessions** are 30-minute access tokens with no refresh token.
- **Profile preferences** are stored in the browser only.
- **Alembic:** the existing database's Alembic stamp doesn't match this repository's migrations. Don't run Alembic against it (see the database report, §E and §I).
