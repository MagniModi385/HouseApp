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
