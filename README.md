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
python init_db.py             # creates all tables
python create_admin.py        # creates your first admin account
uvicorn main:app --reload     # API on http://localhost:8000  (docs: /docs)
```

Run the tests (no database needed, they use in-memory SQLite):

```powershell
python -m pytest tests -q
```

`.env` values: `DATABASE_URL`, `JWT_SECRET_KEY`, `SMTP_EMAIL`, `SMTP_APP_PASSWORD`
(Gmail app password, needed for verification and reset emails), `FRONTEND_URL`,
`CORS_ORIGINS`. See `.env.example`.

> **Warning:** do not run `alembic upgrade head` on a database that already has
> users. The included migration `20261112_01` drops and recreates the `users`
> table. For a fresh database use `python init_db.py` instead.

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
| `VITE_DEMO_MODE` | `false` = use the real backend. Anything else = fake in-browser demo data |
| `VITE_GOOGLE_CLIENT_ID` | Optional, only for Google sign-in (backend support not implemented yet) |

If you expose the backend through ngrok, put the ngrok URL in `VITE_API_BASE_URL`
and add the frontend origin to `CORS_ORIGINS` in the backend `.env`.

## 3. Translation flow

1. The user records with the camera (Live Camera) or uploads a video (Upload Video).
2. The frontend sends the video to `POST /api/translate`.
3. The backend validates the file (extension, content type, real file signature,
   250 MB limit), stores it in `backend/private_uploads/` (never served publicly),
   records a processing activity, runs the recognizer and saves the result.
4. English and Urdu text are shown and saved to the user's history
   (`GET /api/translations`).

### Plugging in the real PSL model

`backend/recognizer.py` currently contains a **mock** recognizer that returns sample
sentences (the UI labels it "Demo recognizer"). Replace the body of
`recognize_video(video_path)` with your real pipeline and keep the return format:
`{"text_en": str, "text_ur": str, "confidence": float}`. Also change `MODEL_NAME`.

## 4. API summary

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/signup`, `login`, `verify-email`, `forgot-password`, `reset-password`; `GET/PUT /api/auth/me`; `PATCH /api/auth/me/password` |
| Translation | `POST /api/translate`, `GET /api/translations`, `GET/DELETE /api/translations/{id}` |
| Admin | `/api/admin/users`, `psl-dictionary`, `knowledge-base`, `system-logs`, `processing-activity`, `dashboard/summary` |

## 5. Known limitations

- The recognizer is a mock until the real PSL model is connected.
- Google sign-in and pending-email-change endpoints are called by the frontend but
  not implemented in the backend yet.
- The profile settings page stores preferences in the browser only.
- Access tokens expire after 30 minutes and there is no refresh token.

## PSL greeting avatar (landing page)

The landing hero shows an interactive 3D avatar greeting visitors in two lines.
Until a real PSL signer's recording is imported and approved, it plays a clearly
marked placeholder wave ("Preview animation").

- How to record and import the signer's greeting, review checklist and how to
  mark lines as verified: [docs/PSL_AVATAR.md](docs/PSL_AVATAR.md)
- What a 3D artist must deliver for `avatar.glb`: [docs/AVATAR_SPEC.md](docs/AVATAR_SPEC.md)
