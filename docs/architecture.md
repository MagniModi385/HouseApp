# Architecture (first version, Phase 1)

The authoritative design is `docs/implementation-plan.md` (v2). This file
describes what is actually built and how the pieces fit together.

## Services

```
Browser (React SPA)
      │  /api/* (same origin)
      ▼
  api — FastAPI (uvicorn)
      │  SQL                         │ enqueue jobs
      ▼                              ▼
  PostgreSQL 16                 jobs table (ADR-004)
      ▲                              │
      │                              ▼
      └──────────────────── worker — python -m app.worker
                                     │
                                     ▼
                          S3 API (RustFS local, S3 prod)
```

- **api** and **worker** are built from the same image (`backend/Dockerfile`)
  and started with different commands.
- **db** is PostgreSQL 16 in a container (`postgres:16`). No managed database.
- **s3** is any S3-compatible endpoint. Local development uses RustFS
  (`rustfs/rustfs`) because the MinIO Docker images were removed in 2026.
- **web** is the Vite dev server locally; in production Caddy serves the static
  build and forwards `/api/*` to the API on one domain.

## Backend layout

```
backend/app/
  main.py          app factory, middleware, exception handlers, routers
  config.py        Pydantic Settings (environment variables only)
  errors.py        AppError -> { error_code, message, details }
  logging.py       JSON logs + request ID middleware (X-Request-ID)
  storage.py       S3 API wrapper (put/get/presign/delete, ensure bucket)
  worker.py        job queue: claim, heartbeat, reaper, retries, noop handler
  db/              SQLAlchemy Base + session
  models/          ORM tables (jobs, ai_calls in Phase 1)
  schemas/         Pydantic response models
  routers/         health (/health, /ready), jobs (/api/v1/jobs/{id})
  tests/           pytest suite (Postgres + object storage in CI)
```

## API conventions

- Everything under `/api/v1`, except `/health` and `/ready`.
- Success responses: JSON. Job-backed actions return `202 { "job_id" }`.
- Errors: `{ "error_code": "...", "message": "...", "details": ... }`.
- Request IDs: read from `X-Request-ID` or generated; echoed on the response and
  included in JSON logs.

## Job queue (ADR-004)

- A `jobs` row has `type`, `payload`, `status` (`queued`, `running`,
  `succeeded`, `failed`, `cancelled`), `attempts`, `max_attempts`, `run_after`,
  `locked_by`, `heartbeat_at`, `result`, `error_code`, `error_message`.
- Workers claim with `SELECT ... FOR UPDATE SKIP LOCKED`, send a heartbeat every
  10 s, and retry transient failures with exponential backoff up to
  `max_attempts`. Non-retryable errors fail at once.
- A reaper re-queues `running` jobs whose heartbeat is older than 2 minutes, but
  only while `attempts < max_attempts`; otherwise the job is marked `failed`
  (`WORKER_LOST`), so a job that kills its worker can't loop for ever.
- A worker writes a job's outcome only while it still owns the running job. A
  cancelled or re-queued job is never overwritten; handlers can call
  `job_cancelled()` to stop early.
- `POST /api/v1/jobs/{id}/cancel` cancels queued or running jobs.
- Phase 1 ships one handler: `noop`.

## Accounts, projects and admin settings (Phase 2)

- **Sign-in:** `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`,
  `GET /users/me`. Passwords use Argon2. The access token is a 15-minute JWT kept in
  browser memory. The refresh token is random, stored only as a SHA-256 hash, sent as an
  httpOnly, `SameSite=Strict` cookie on `/api/v1/auth`, and rotated on every use. A token
  used a second time (after a 10-second grace for two windows refreshing together) closes
  the whole family. Sign-in attempts are limited per address and e-mail, in memory of the
  API process (fine for one API container).
- **Ownership:** `current_user` and `owned_project` are the only way routes reach user
  data; both return 404 for someone else's project or job. `test_ownership.py` walks the
  router table and fails if a route with an id parameter has no ownership resource.
- **Projects:** create, list, read, update (needs the `version` the client last saw, else
  409 `VERSION_CONFLICT`), duplicate, soft delete (queues a `cleanup_project` job).
- **Admin settings:** table `app_settings`; `GET/PUT /admin/settings` for administrators.
  Environment variables are the defaults, a saved value wins, reads are cached for 30 s.
  An administrator is an ordinary account with `is_admin`, set by `ADMIN_EMAILS` at start-up
  or `make create-admin EMAIL=...`; there is no separate login (D6).
- **Frontend:** register, sign-in, projects dashboard, project page with the wizard steps
  (only "Project details" is open), and an admin-only Settings page. The API client
  refreshes the session once on a 401 and repeats the request.

## Photos and the photo check (Phase 3)

- **Upload** `POST /projects/{id}/images` (multipart): Stage 1 checks in `image_checks.py`
  (format by magic bytes, size, resolution, blur, exposure, duplicate hash, EXIF orientation
  applied, all metadata removed), then three JPEG copies are stored under
  `projects/<project>/images/<image>/` and a `guardrail_check` job is queued. 202 returns the
  photo (`checking`) and the job id.
- **Stage 2** `guardrail_check` (worker): checks the admin limits (`ai_limits.py`), asks the
  vision model through `app/ai/providers/` (one `openai_compat` adapter for DeepSeek, Gemini,
  Groq, OpenRouter, Ollama, vLLM, llama.cpp; `fake` for development), parses the answer into
  `VisionCheck` and lets `guardrails.py` decide. Every call is written to `ai_calls`. When the
  model can't be used the photo becomes `check_pending` (not an error); `POST
  /images/{id}/recheck` queues the check again.
- **Sides:** four rows per project (`front`, `left`, `right`, `rear`), created with the
  project; a photo is tagged to one.
- **Ownership:** `owned_image` resolves a photo through its project; other users get 404.

## Walls, outlines and measurements (Phase 5)

- **Tables:** `planes` (a wall: four corners in working-photo pixels, the scale the user gave
  and what was computed from it) and `regions` (an outline: label, points, order, attributes).
- **`measurement.py`:** pure functions. Four corners become a rectangle by a homography;
  a known length on the wall (or its typed width and height) gives the scale; outlines are
  measured in that straightened space with shapely. Windows, doors and gates are cut out of
  the walls they overlap. Each label has its own rule (plan 5.3). Every figure carries an
  uncertainty band from the calibration method (ADR-006 starting values).
- **API:** `GET/PUT /images/{id}/planes` and `/regions` (bulk save with the project version;
  a refused save changes nothing), `PATCH /projects/{id}/sides/{id}`,
  `GET /projects/{id}/measurements` (per side and plane, totals, warnings).
- **Editor:** `PhotoCanvas` (Konva) draws and edits; `editorState` is a reducer with undo
  and redo; `useGeometryEditor` loads and saves; panels for outlines, scale, sides and totals.
- **Browser tests** in `e2e/` drive the real app in Chrome or Edge, including a phone-sized
  screen with touch.

## Frontend layout

```
frontend/src/
  main.tsx             providers: QueryClient, BrowserRouter
  App.tsx              shell + routes
  api/client.ts        fetch wrapper, error format -> ApiError
  api/jobs.ts          job endpoints
  i18n/errors.ts       error_code -> plain-language message + fix (Appendix A)
  store/uiStore.ts     Zustand toast store
  components/ToastHost.tsx
  pages/               HomePage, NotFoundPage
  test/setup.ts        jest-dom matchers
```

The Vite dev server proxies `/api` to `VITE_API_PROXY_TARGET` (default
`http://localhost:8000`; `http://api:8000` in Compose).

## Local stack (Phase 1)

`docker-compose.yml` runs `db`, `s3`, `migrate` (one-shot `alembic upgrade head`),
`api`, `worker`, `web`. The API and worker wait for `db`, `s3` and `migrate`;
`/ready` also reports whether the database is at the latest migration. Presigned
image links are signed for `S3_PUBLIC_ENDPOINT_URL` so a browser can open them; on startup in development it creates the bucket if
missing.

## Tests

- Backend: pytest against a real Postgres 16 container and object storage
  (RustFS). Tests use their own database (`<name>_test`, created on first run and
  migrated with Alembic), never the development one. Alembic
  upgrade/downgrade is also exercised in CI, and CI builds the Docker image.
- Frontend: Vitest + React Testing Library; `NODE_ENV=test` is forced in the
  Vitest config because React's production build has no `act`.
- AI providers are never called by tests.

## Known deviations from the plan

Recorded in `docs/PROGRESS.md` → Deviations: RustFS instead of MinIO; oxlint
instead of eslint (Vite 8 default).
