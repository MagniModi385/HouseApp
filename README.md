# Rennovate — AI-Based Exterior House Renovation & Cost Estimation System

A pre-construction planning assistant: upload photos of a house exterior, have
the building parts outlined, measure and correct the regions, apply materials,
get quantities and a transparent cost estimate, preview the redesign and
download a report.

- **Developer guide** (how everything works, what is used, how it runs): `docs/developer-guide.md`
- Problem statement: `docs/AI-Based Exterior House Renovation & Cost Estimation System.md`
- Implementation plan (v2): `docs/implementation-plan.md`
- Progress and hand-offs: `docs/PROGRESS.md`
- Architecture: `docs/architecture.md`
- Decisions (ADRs): `docs/decisions/`

## Try it as a user

The app has three **Read me pages** that anyone can open (even before signing in), linked as **Read me** in the top bar:

| Page | Address | What is on it |
|---|---|---|
| **Guide** | `/help` | The recorded walkthrough video, how to test the whole flow in eight steps, a description of every page and every part of the screen |
| **Sample photos** | `/help/photos` | Six real house photos (easy to hard) to download and try, with what to expect from each and their credits |
| **Limitations** | `/help/limitations` | The models used and where they run, and what the application cannot do |

The pages are written in `frontend/src/content/` (`guide.md`, `limitations.md`, `samples.ts`); the photos are in `frontend/public/samples/`.
The walkthrough video (`walkthrough.mp4`, about 50 MB, 11 minutes, 1080p) is **not in git**: it sits in a folder next to the server and is served at `/media/walkthrough.mp4`
(on the Mac set-up: `~/houseproject/run/media/walkthrough.mp4`; elsewhere set `MEDIA_DIR`; to change the video, replace that file).

The shortest test: register, create a project, upload `01-gokarna-two-storey.jpg` from the sample photos, press **Find the parts for me** in step 3, add the
ticked parts and Save, type the wall's width and height in step 4, pick a paint in step 5, then Make preview, Work out the estimate and Make a report.
A step does not open until the one before it is complete. The test script for the owner is `docs/testing-guide.md`.

Hosting on a Mac at home (Docker, with the models running locally): `docs/mac-hosting.md`. After a restart of the Mac, `bash ~/houseproject/start-houseapp.sh`
brings everything back.

## Stack

- **Backend:** Python 3.12, FastAPI, SQLAlchemy 2, Alembic, PostgreSQL 16
- **Worker:** same image as the API, `python -m app.worker` (Postgres job queue, ADR-004)
- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS, React Router, TanStack Query, Zustand
- **Storage:** S3 API (RustFS locally, S3 in production)
- **Tests / lint:** pytest, ruff, Vitest + React Testing Library, oxlint

## Run locally (Docker)

Requires Docker with the Compose plugin.

```bash
make up
```

| Service | URL |
|---|---|
| Web app | http://localhost:5173 |
| API docs | http://localhost:8000/docs |
| Readiness | http://localhost:8000/ready |

First account: open the web app, choose "Create an account", then make it an
administrator (to see Settings) with:

```bash
make create-admin EMAIL=you@example.com
```

Photo check: by default a fake model says every photo is a fine house. To use a real model
set `AI_VISION_PROVIDER=openai_compat` plus `AI_VISION_BASE_URL`, `AI_VISION_MODEL` and
`AI_VISION_API_KEY` in your shell or a root `.env` before `make up` (examples in
`backend/.env.example`).

Your data: the database lives in the Docker volume `houseapp_postgres_data` and the photos in
`houseapp_s3_data`. Export both to `backups/` with `make export-data` (or
`./scripts/export-data.sh`), and put them back on any machine with
`make import-data DB=backups/houseapp-db-....sql.gz FILES=backups/houseapp-files-....tgz`.
The database export is plain SQL, so it also restores on a different Postgres version.

Other commands:

```bash
make migrate   # alembic upgrade head
make test      # backend + frontend tests
make lint      # ruff + oxlint + typecheck
make logs      # follow api and worker logs
make down      # stop everything
```

`make seed` loads the material catalogue (the API also does this on start); `make smoke-ai` is still a placeholder.

## Run without Docker (optional)

Backend:

```bash
cd backend
cp .env.example .env          # point DATABASE_URL and S3_ENDPOINT_URL at your services
uv sync --extra dev
uv run alembic upgrade head
uv run uvicorn app.main:app --reload
```

Frontend:

```bash
cd frontend
npm install --include=dev
npm run dev                   # proxies /api to VITE_API_PROXY_TARGET (default http://localhost:8000)
```

## Layout

```
backend/       FastAPI app, worker, Alembic migrations, tests
frontend/      React SPA
spikes/        Phase 0 throwaway experiments (measurement, segmentation, edit, vision)
fixtures/      Test photos and ground truth (blocked on owner input)
docs/          Problem statement, plan, progress, ADRs, architecture
infra/         Deployment: app machine, segmenter machine, Mac at home (infra/mac), local rehearsal
```

## Conventions

- All API routes live under `/api/v1`; errors are always
  `{ "error_code", "message", "details" }`.
- Job-backed actions return `202 { job_id }` and are polled with
  `GET /api/v1/jobs/{id}`.
- Secrets never go in git; configuration comes only from environment variables
  listed in `backend/.env.example` and `frontend/.env.example`.
