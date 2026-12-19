# Rennovate developer guide

Written 2026-12-19 for a developer who has never seen the project. It was checked against the code in the working tree on that date
(including the Mac auto-start command, the confirm-password field and the "Read me" tab). Where a number or a name can go
stale, the file that is the source of truth is named: trust that file over this text.

## Contents

1. [What this is](#1-what-this-is)
2. [Architecture at a glance](#2-architecture-at-a-glance)
3. [Tech stack](#3-tech-stack)
4. [Repository map](#4-repository-map)
5. [Backend in depth](#5-backend-in-depth)
6. [The domain services](#6-the-domain-services)
7. [The segmentation service](#7-the-segmentation-service)
8. [Frontend in depth](#8-frontend-in-depth)
9. [Local development](#9-local-development)
10. [Configuration reference](#10-configuration-reference)
11. [How it runs on the Mac](#11-how-it-runs-on-the-mac)
12. [Deployment to AWS (planned)](#12-deployment-to-aws-planned)
13. [Security and privacy notes](#13-security-and-privacy-notes)
14. [Decisions and where to read more](#14-decisions-and-where-to-read-more)
15. [Troubleshooting](#15-troubleshooting)
16. [Contributing conventions](#16-contributing-conventions)

---

## 1. What this is

Rennovate is a pre-construction planning assistant for homeowners (problem statement:
[AI-Based Exterior House Renovation & Cost Estimation System.md](AI-Based%20Exterior%20House%20Renovation%20%26%20Cost%20Estimation%20System.md)).
A user uploads photos of a house exterior, has the building parts (walls, windows, doors, balconies, railings...) outlined on the photo, gets
their areas measured, picks materials for each part, sees a preview of the redesigned house, gets quantities and a transparent cost estimate
(₹, GST, contingency, low/high range) and downloads a PDF report to hand to a contractor. India is the target region (decision D1): money is
stored in paise, areas are shown in square feet first, rates are sample values.

### The user flow (eight steps)

Defined in `frontend/src/workspace/steps.ts`. A step does not open until the one before it is complete (section 8.4).

| # | Step | What the user does | What the system does |
|---|---|---|---|
| 1 | Project details | Names the project; sets storeys, wall condition, climate, units | Stores the project settings; they feed measurement, quantities, guidance and cost |
| 2 | Upload photos | Adds photos, tags each with a side (front, left, right, rear) | Local photo checks, stores three JPEG copies, queues the vision check (Groq) |
| 3 | Outline the parts | Draws outlines, or uses "Outline with help" (click or box) or "Find the parts for me" | The segmentation service suggests outlines; the user ticks, edits and saves |
| 4 | Measure | Places a four-corner frame on each wall and types its width and height (or uses a door as ruler) | Straightens each wall (homography), computes areas with a +/- band, per side |
| 5 | Choose materials | Picks a material per part (colour, coats, tile size); several designs possible | Ranks materials by climate and part (guidance), computes quantities |
| 6 | Preview | Presses Make preview; slider / side-by-side; light from left or right | Worker draws the new materials onto the photo (no AI model) |
| 7 | Estimate | Presses Work out the estimate; may edit rates | Stores an immutable estimate (material, labour, preparation, scaffolding, contingency, GST) |
| 8 | Report | Presses Make a report | Worker makes a PDF (WeasyPrint) with photos, previews, measurements, what to buy, cost, assumptions |

### Status

Source of truth: `docs/PROGRESS.md` (status board, owner decisions D1 to D8, open issues). Summary on 2026-12-19:

| Area | State |
|---|---|
| All eight steps, accounts, admin settings, material catalogue (20 sample materials), guidance, preview, estimate, PDF | **Built** and tested (backend pytest, frontend Vitest, Playwright scripts in `e2e/`) |
| "Outline with help" (click or box, SAM 2.1) and "Find the parts for me" (OWLv2 + Grounding DINO + Mask2Former + SAM 2.1) | **Built**; suggestions are a first guess that the user reviews |
| Hosting on a Mac (Docker Desktop, ngrok link, auto-start) | **Built and in use** (`infra/mac/`) |
| Two-machine AWS deployment | **Files written and rehearsed locally; never run on AWS** (section 12) |
| Automatic detection of every part type (SAM 3 with text prompts) | **Deferred**; SAM 3 weights are gated and not used |
| Edge snapping of outlines (P7.2), live Three.js preview (P7.10), AI image editing (P10, dropped), guidance P11.3/P11.4 | Deferred or dropped (see `docs/PROGRESS.md`) |
| Hardening (P12), documentation phase (P14), frontend polish F5 (accessibility pass, owner review) | Not started or open |
| ADR-006 measurement bands | "Proposed": checked on synthetic walls and one real US bungalow only; no tape-measured Indian house yet |

**Development-project limits (owner decisions, not defects):** no commercial use (D4), built for one tester with no load testing (D7),
Groq's free-tier data terms accepted for test photos only (D7), all prices and GST rates are sample values (D2), English only, no password
reset by e-mail, data lives in Docker volumes on one machine.

---

## 2. Architecture at a glance

```
                          Browser (React SPA, plain http on the LAN, https through ngrok)
                                      |
                                      v
 ngrok agent (host process) ----> Caddy  (one address for everything)
 optional, Mac only                |  /            static web app (built files, SPA fallback to index.html)
                                   |  /api/*  /ready  /health  ---> api:8000      FastAPI (uvicorn, 1 worker)
                                   |  /files/*  ---> s3:9000       RustFS (Host header set to s3:9000)
                                   |  /media/*  ---> read-only folder next to the server (walkthrough video)
                                   v
        +--------------------------+--------------------------+
        |  api  (FastAPI)          |  worker  (python -m app.worker, same image as the api)
        |   - REST /api/v1         |   - claims jobs: guardrail_check, render, report, cleanup_project
        |   - presigned links      |   - heartbeats, reaper, retries (ADR-004)
        +--+---------+-------------+-----------+------------------+
           |         |                         |                  |
           | SQL     | S3 API                  | HTTPS            | HTTP + bearer token
           v         v                         v                  v
      PostgreSQL 16  RustFS (local, Mac)   Groq, OpenAI-style   segmenter:8800  (SAM 2.1 + part finder)
      (jobs queue    or Amazon S3 (AWS)    /chat/completions    called by the API, synchronously
       lives here)   photos, renders, PDFs  photo check only    (/v1/segment, /v1/find-parts, /health)
```

Who talks to whom (verified in code):

- The **browser** only ever talks to one origin: `/api/v1/...` for data, `/files/...` (Mac) or presigned storage links for pictures.
- The **API** never calls Groq. The vision call is made by the **worker** inside the `guardrail_check` job (`services/guardrail_job.py`).
- The **API** calls the **segmentation service** synchronously while the user waits (`routers/segmentation.py`, `ai/segmenter.py`).
  Segmentation is not a job. The client timeout is 180 s for find-parts (`FIND_TIMEOUT_SECONDS`) and `SEGMENTER_TIMEOUT_SECONDS` (90 s) for click-or-box.
- **Postgres is also the queue** (`jobs` table, `FOR UPDATE SKIP LOCKED`, ADR-004). There is no Redis.
- **ngrok** is only a tunnel from the internet to Caddy's port on the Mac; it is a host process, not a container.

### What runs where

| Part | Local dev compose (`docker-compose.yml`) | Mac set-up (`infra/mac`, project `houseapp-mac`) | Planned AWS (two EC2 machines) |
|---|---|---|---|
| Web app | `web`: Vite dev server on :5173 (proxies `/api`); no Caddy | `caddy` container serves the built app on :8088 | `caddy` on the app machine, ports 80 and 443, real certificate |
| API | `api` (`uvicorn --reload`) :8000 | `api` (1 uvicorn worker) | `api`, same compose as the Mac |
| Worker | `worker` (no reload) | `worker` | `worker` |
| Database | `db` postgres:16, published on :5432 | `db` postgres:16, not published | `db` postgres:16 in a container on the app machine |
| Object storage | `s3` RustFS :9000 | `s3` RustFS (published on :9100), links served through `/files` | Amazon S3 bucket via the instance role (no keys) |
| Migrations | `migrate` one-shot at start | `migrate` (profile `tools`) run by `deploy.sh` | same |
| Segmentation | optional profile `segmenter` (`make segmenter`), 127.0.0.1:8800 | `segmenter` container (6 GB, 4 CPUs), no published port | separate EC2 machine, port 8800 from the app machine's security group only |
| Photo check | fake by default; Groq if configured | Groq (key in the Mac's `.env`) or fake | Groq (key in SSM) |
| Public access | none | ngrok tunnel to 127.0.0.1:8088 | domain + Let's Encrypt (or Caddy internal certificate) |

---

## 3. Tech stack

Versions: backend dependencies are lower bounds in `backend/pyproject.toml`; the exact resolved versions below come from `backend/uv.lock` and
`frontend/package-lock.json` at the time of writing. Check the lock files for the truth.

### Backend (Python 3.12, `requires-python >=3.12`)

| Library | Resolved | Role |
|---|---|---|
| FastAPI / uvicorn | 0.168.2 / 0.58.0 | HTTP API, OpenAPI docs at `/docs` |
| SQLAlchemy / psycopg 3 | 2.1.10 / 3.3.10 | ORM (typed `Mapped[...]`), PostgreSQL driver |
| Alembic | 1.20.1 | Migrations (`backend/alembic/versions/0001..0009`) |
| pydantic-settings | 2.16.4 | Configuration from environment variables (`app/config.py`) |
| boto3 | 1.45.3 | S3 API client (RustFS locally, S3 in AWS) |
| argon2-cffi / PyJWT | 25.1.0 / 2.15.1 | Password hashing; HS256 access tokens |
| email-validator, python-multipart | 2.4.0 / 0.0.36 | E-mail format; multipart upload |
| Pillow / pillow-heif | 13.0.0 / 1.9.0 | Image decode/encode, HEIC |
| NumPy / OpenCV (headless) | 2.5.5 / 5.1.0.95 | Photo checks, renderer, report overlays |
| Shapely | 2.2.0 | Polygon maths for measurement |
| WeasyPrint / Jinja2 | 70.0 / 3.1.6 | PDF report from `templates/report.html` (ADR-005); needs Pango/Cairo in the image |
| httpx | 0.29.0 | Vision provider and segmentation clients |
| pytest / pypdf / ruff (dev extra) | 9.2.0 / 7.4.1 / 0.17.8 | Tests, PDF assertions, lint and format |

### Frontend (Node 24, ES modules, TypeScript strict-ish: `noUnusedLocals`, `erasableSyntaxOnly`)

| Library | Resolved | Role |
|---|---|---|
| React / react-dom | 19.3.1 | UI |
| Vite / @vitejs/plugin-react | 8.4.4 / 6.3.1 | Dev server and build; dev proxy for `/api` |
| TypeScript | 7.0.2 | `tsc -b` type check (also part of `npm run build`) |
| Tailwind CSS + @tailwindcss/vite | 4.3.5 | Styling; tokens in `src/index.css` (`@theme`) |
| @tanstack/react-query | 5.108.8 | Server state, polling |
| Zustand | 5.1.0 | Small client stores (auth, toasts, save state) |
| react-router-dom | 7.18.8 | Routing |
| Konva / react-konva | 10.14.0 / 19.3.2 | Canvas editor for outlines and wall frames |
| lucide-react | 1.94.0 | Icons |
| marked | 15.0.12 | Renders the bundled Read me Markdown |
| @fontsource-variable/inter | 5.3.2 | Bundled Inter font |
| Vitest / jsdom / Testing Library / vitest-canvas-mock | 5.1.2 / 29.1.1 / 16.3.3 / 1.2.0 | Unit and component tests |
| oxlint | 1.98.0 | Lint (instead of eslint) |

`e2e/` has its own `package.json` with `playwright-core` 1.66.1 (uses an installed Chrome or Edge, no bundled browser).

### Images and services

| Image | Used for |
|---|---|
| `python:3.12-slim` | `backend/Dockerfile` (adds `libpango-1.0-0 libpangoft2-1.0-0 libcairo2 fonts-dejavu-core`; runs as user `app`, uid 1000) and `segmenter/Dockerfile` (CPU PyTorch from the PyTorch CPU index; user `seg`) |
| `postgres:16` | Database everywhere |
| `rustfs/rustfs:latest` (unpinned, known issue 4 in `docs/PROGRESS.md`) | S3-compatible storage for dev, Mac and CI (MinIO images were removed in 2026) |
| `node:24-alpine` then `caddy:2-alpine` | `infra/app-box/web.Dockerfile` builds the SPA and serves it from Caddy |
| `node:24-alpine` | Dev `web` service |
| `ollama/ollama:latest` | Optional `local-vision` profile only |

### Models

Source of truth for the user-facing list: `frontend/src/content/limitations.md`. The Hugging Face ids below were cross-checked against
`segmenter/app/engine.py` and `segmenter/app/finder.py`: they match.

| Model | Id | Role | Runs | Licence as recorded in this repo |
|---|---|---|---|---|
| SAM 2.1 Tiny (31.4 M parameters) | `facebook/sam2.1-hiera-tiny` (env `SEGMENTER_MODEL`) | Turns a click or box into an outline; also outlines each found box | segmenter, CPU | ADR-001 lists "Apache-2.0 (check weights)" |
| OWLv2 | `google/owlv2-base-patch16-ensemble` | Open-vocabulary boxes: window, door, balcony, pillar, railing | segmenter, CPU | not recorded in the repo: read the model card |
| Grounding DINO | `IDEA-Research/grounding-dino-base` | Second opinion for window and door boxes | segmenter, CPU | not recorded in the repo |
| Mask2Former (ADE20K semantic) | `facebook/mask2former-swin-large-ade-semantic` | Outlines "building" / "house" = the wall | segmenter, CPU | not recorded in the repo |
| Qwen vision model on Groq | `qwen/qwen3.8-27b` (hosted, OpenAI-compatible) | Photo check: fills a small form; rules decide (ADR-003) | Groq's servers | hosted service; free-tier data terms accepted for test photos only (D7) |

Not used: SAM 3 (gated, not approved), any image-generation model (ADR-002), local Qwen3-VL / VisionPsy2 (trials only, `spikes/vision/`).
The four part-finding models are about 3 GB of weights downloaded on first start into the volume mounted at `/cache/hf` (`HF_HOME`).
Note: ADR-003 says the model choice is "linked from `docs/limitations.md`"; that file does not exist (the text lives in `frontend/src/content/limitations.md`).

---

## 4. Repository map

```
HouseApp/
  README.md                      overview, quick start (partly older than the code: see section 15.1)
  Makefile                       up, down, test, lint, migrate, seed, create-admin, segmenter, export-data, rehearse ...
  docker-compose.yml             LOCAL DEV stack: db, s3, migrate, api, worker, web; profiles segmenter, local-vision
  .github/workflows/             backend-ci.yml, frontend-ci.yml, build-images.yml (manual, pushes to GHCR)
  .pre-commit-config.yaml        whitespace/yaml hooks + ruff (backend only)
  backend/
    Dockerfile  alembic.ini  pyproject.toml  uv.lock  .env.example
    alembic/versions/            0001..0009 migrations
    app/
      main.py                    app factory, exception handlers, lifespan (sync_admins, sync_catalogue, ensure_bucket)
      config.py                  Settings (every environment variable)
      errors.py  job_errors.py   AppError; JobError / NonRetryableJobError
      logging.py                 JSON logs + X-Request-ID middleware
      storage.py                 S3 wrapper (put/get/delete/presign/ping/ensure_bucket)
      ratelimit.py               in-memory sliding-window limiter (sign-in only)
      worker.py                  the job worker; cli.py: `create-admin`
      db/                        engine, SessionLocal, get_db, Base
      dependencies/auth.py       current_user, require_admin, owned_project/image/variant/render/report
      routers/                   admin, auth, estimates, geometry, guidance, health, images, jobs, materials,
                                 projects, renders, reports, segmentation, users, variants
      schemas/                   Pydantic request/response models (+ text.py: clean_text, clean_name)
      models/                    SQLAlchemy tables (one file per table family)
      services/                  domain logic: image_checks, guardrails, guardrail_job, ai_limits, settings_service,
                                 measurement, geometry_service, region_rules, project_measurements, sides, versioning,
                                 catalogue, quantity, variant_quantities, cost, estimates, guidance, job_limits,
                                 messages, cleanup, auth_service, render/ (engine, scene, textures, job),
                                 report/ (builder, overlay, text, job)
      ai/                        providers/ (base, factory, openai_compat, fake) and segmenter.py (client)
      data/                      default_materials.json (20 materials + prep rules), guidance_rules.json
      templates/report.html      the PDF template
      tests/                     pytest suite (conftest.py, helpers.py, scene.py, golden/*.png, test_*.py)
  frontend/
    src/api/                     one file per API area + client.ts (fetch wrapper, refresh)
    src/components/              step screens and their parts (outline/, measure/, materials/, estimate/, report/, upload/)
    src/pages/                   Dashboard, Login, Register, Project, Settings, NotFound, help/ (Read me pages)
    src/workspace/               project frame: steps, status/gating, rail, header, footer, details step, save state
    src/lib/                     pure logic: editorState, frames, geometry, foundParts, materials, money, overlay, ...
    src/hooks/                   useGeometryEditor, useAssist, useFindParts, useSegmentationStatus
    src/store/                   Zustand: authStore, uiStore (toasts), saveStateStore
    src/ui/                      design system (Button, Card, Dialog, Field, ... index.ts barrel)
    src/content/                 guide.md, limitations.md (Markdown), samples.ts
    src/i18n/errors.ts           error_code -> plain-language message and fix
    src/test/                    mockApi.ts, renderApp.tsx, hooks.ts, setup.ts
    public/samples/              six sample house photos + ATTRIBUTION.txt
  segmenter/
    app/main.py                  FastAPI service: /v1/segment, /v1/find-parts, /health
    app/engine.py                SAM 2.1 engine (+ FakeEngine)    app/finder.py   part finder (+ FakeFinder)
    tests/                       test_service.py, test_finder.py  (fake engine, no model)
  infra/
    app-box/                     production compose, Caddyfile, web.Dockerfile, scripts/ (deploy, rollback, backup, restore-drill, fetch-secrets, common)
    mac/                         setup.sh, start-houseapp.sh, docker-compose.mac.yml
    segmenter-box/               compose + deploy.sh for the segmentation machine
    iam/                         role policies, trust policy, S3 lifecycle rule
    bootstrap.sh                 one-time set-up of a fresh EC2 machine
    rehearse.sh, rehearse-release-test.sh   the production setup on one computer
  e2e/                           Playwright scripts (*.mjs) driving the real app in Chrome/Edge
  docs/                          this guide, architecture, plan, ADRs, PROGRESS, estimation-method, material-guidance,
                                 mac-hosting, deployment, operations, testing-guide, user-workflow, demo-script, screens/
  scripts/                       export-data.sh, import-data.sh (dev stack data)
  spikes/                        Phase 0 throwaway experiments (measure, render, segment, vision)
  fixtures/                      photo licence rules and real-house research notes (photos not committed)
```

---

## 5. Backend in depth

### 5.1 Start-up (`app/main.py`)

`create_app()` is called at import (`app = create_app()`). It configures JSON logging, calls `settings.check_production()`, registers
exception handlers, adds `RequestIDMiddleware`, mounts `health` at the root and every other router under `/api/v1`.

The lifespan runs once per process, in this order:

1. `sync_admins()`: every e-mail in `ADMIN_EMAILS` that already has an account gets `is_admin = true` (failures are logged, not fatal).
2. `sync_catalogue()`: `catalogue.seed_materials` adds catalogue entries from `data/default_materials.json` whose slug is missing. Existing rows
   and admin edits are kept. (Tests monkeypatch this out.)
3. `ensure_bucket()`: only when `S3_ENDPOINT_URL` is set (local and Mac). On AWS the endpoint is empty and the bucket must already exist.

`check_production()` raises (the process will not start) when `APP_ENV=production` and the JWT secret still starts with `dev-only-secret`, or
`AI_VISION_PROVIDER=fake`. The Mac and the rehearsal therefore run as `APP_ENV=staging`.

### 5.2 Configuration

Every setting is in `app/config.py` (class `Settings`); the full table with environment variable names, defaults and secrecy is in
[section 10](#10-configuration-reference). Settings are read from the environment (and a `.env` in the working directory); unknown variables are
ignored (`extra="ignore"`), which is why the compose `.env` can carry infrastructure keys that the app never reads.

Admin-editable limits (table `app_settings`, `services/settings_service.py`): the environment gives the first defaults, a value saved in Settings
wins, reads are cached for 30 s per process. Keys: `ai_daily_budget_usd`, `ai_user_daily_quota`, `ai_max_concurrent_per_user`, `ai_enabled`,
`reject_other_buildings`.

### 5.3 Authentication (`services/auth_service.py`, `routers/auth.py`, `dependencies/auth.py`)

- **Passwords:** Argon2 (`argon2-cffi` defaults), rehashed on login when parameters change. An unknown e-mail is verified against a dummy hash so
  timing does not reveal accounts. Registration needs password length 8 to 128 and a name; the frontend adds a **Confirm password** field
  (client-side only: the API does not receive it).
- **Access token:** JWT, HS256, claims `sub`, `type=access`, `iat`, `exp`, lifetime `JWT_ACCESS_MINUTES` (15). **The signing key is `JWT_SECRET`**,
  read from the environment. The development default is a literal string in `config.py` / `.env.example`; production refuses to start with it.
  On the Mac the key is generated once by `setup.sh` (`openssl rand -hex 32`) and kept in `~/houseproject/run/app/.env`.
  No known JWT issue is recorded in the repo's docs. Changing `JWT_SECRET` signs everyone out (`docs/operations.md`).
- **Refresh token:** random (`secrets.token_urlsafe(48)`), stored only as a SHA-256 hash in `refresh_tokens`, delivered as cookie
  `houseapp_refresh` (httpOnly, `SameSite=Strict`, path `/api/v1/auth`, `Secure` when `COOKIE_SECURE` or production), lifetime `REFRESH_DAYS` (30).
  Rotated on every refresh. A token used a second time more than 10 s after rotation revokes its whole family (`REFRESH_REUSED`); within 10 s it
  is treated as two tabs racing (`REFRESH_RACE`, the frontend retries up to two times after 400 ms).
- **Rate limit:** only `POST /auth/login`, in memory, `LOGIN_ATTEMPTS_PER_MINUTE` (10) per `client address|e-mail`, then `429 RATE_LIMITED`.
  Registration and every other route have no rate limit. The limit is per API process (the API runs one uvicorn worker).
- **Admin:** an ordinary account with `is_admin` (decision D6). Set by `ADMIN_EMAILS` (at sign-up and at start-up) or `python -m app.cli create-admin <email>`.
- **Ownership:** `owned_project`, `owned_image`, `owned_variant`, `owned_render`, `owned_report` return **404** for other people's data
  (and for soft-deleted projects). `GET /jobs/{id}` checks `jobs.owner_id`. `tests/test_ownership.py` walks the router table and fails if a
  route with an id parameter is not exercised for ownership.

### 5.4 Data model

17 tables (plus `alembic_version`). All ids are UUIDs, timestamps are `timestamptz`, money is `bigint` paise.

```
users 1--* projects 1--* sides (front,left,right,rear; mode photo|copy|manual|excluded)
                    |--* images --* planes (wall frame, 4 corners, homography, scale, uncertainty)
                    |        \--* regions (outline: label, points, z_order, attributes, plane_id)
                    |--* variants (designs, max 10) --* assignments (material on a region OR a side) --> materials
                    |        |--* renders  (variant x image x light)
                    |        |--* estimates (immutable snapshot)
                    |        \--* reports (PDF)
                    \--* rate_overrides (project x material)
users 1--* refresh_tokens        app_settings (key/value)        jobs (queue)        ai_calls (every model call)
```

| Table | Purpose | Key relations and notes |
|---|---|---|
| `users` | Accounts | `email` unique, `password_hash`, `is_admin`, soft delete (`deleted_at`) |
| `refresh_tokens` | Hashed refresh tokens | `user_id` FK cascade; `family_id` groups one sign-in; `revoked_at` |
| `app_settings` | Admin-editable limits | `key` PK, JSONB `value`, `updated_by` FK to users |
| `projects` | A renovation project | owner FK; settings: storeys 1-4, region, currency, display units, surface condition, climate, contingency, GST %, scaffolding mode and rate; `version` (optimistic locking); soft delete |
| `sides` | The four sides of a house | unique (project, name); `mode`, `copy_of_side_id`, manual width/height/openings |
| `images` | An uploaded photo | project FK, optional side; three storage keys; working-copy `width`/`height` (the coordinate system of everything drawn); `phash`; `status` (checking, accepted, accepted_with_warnings, rejected, check_pending); JSONB `check_result` |
| `planes` | A flat wall in one photo | image FK cascade; `corners` (TL, TR, BR, BL), `homography`, rect size, `calibration` input, `scale_x/y`, `uncertainty_x/y`, `status` uncalibrated or calibrated |
| `regions` | An outlined part | image FK cascade, plane FK set null; `label`, `geometry_type` polygon or polyline, `points`, `z_order`, `source` (ai, user, ai_edited), JSONB `attributes` |
| `materials` | Catalogue entry | unique `slug`; calc method, pack sizes, coverage, tiles, accessories, rates, labour, wastage, texture and colours, `rates_source`; `active` |
| `variants` | A design option | project FK; `copied_from_id` |
| `assignments` | A material on one part | variant FK, material FK restrict; exactly one of `region_id` / `side_id` (check constraint); unique per variant and target; JSONB `options` (colour_hex, colour_name, coats, tile_size, pattern) |
| `renders` | Preview of one photo in one design | variant and image FKs; `light`; `status`; `input_hash`; `renderer_version`; `key`; `warnings` |
| `rate_overrides` | A project's own rate | unique (project, material); nullable rate, labour rate, wastage |
| `estimates` | A stored cost estimate | variant FK; `input_hash`; JSONB `snapshot`, `lines`, `totals` |
| `reports` | A PDF report | variant FK; `estimate_id`, `render_ids` (JSON, not FKs); `status`; `key`; `size_bytes` |
| `jobs` | The work queue (ADR-004) | `type`, JSONB `payload`, `owner_id`, `project_id` (not FKs), `status`, `attempts`, `max_attempts` (3), `run_after`, `locked_by`, `heartbeat_at`, `result`, `error_code` |
| `ai_calls` | One row per model call | `job_id` FK set null, `user_id`, provider, model, purpose, latency, units, `cost_estimate`, status; used for quotas and spend |

Migrations (`backend/alembic/versions/`):

| Revision | Adds |
|---|---|
| 0001 `initial_jobs_ai_calls` | `jobs`, `ai_calls` |
| 0002 `users_projects_settings` | `users`, `refresh_tokens`, `projects`, `app_settings` |
| 0003 `sides_images` | `sides`, `images` |
| 0004 `planes_regions` | `planes`, `regions` |
| 0005 `materials_variants` | `materials`, `variants`, `assignments` (with the one-target check and two partial unique indexes) |
| 0006 `renders` | `renders` |
| 0007 `estimates_rates` | `rate_overrides`, `estimates` |
| 0008 `reports` | `reports` |
| 0009 `project_climate` | column `projects.climate` |

Rules: every migration must be reversible (CI runs `upgrade head`, `downgrade -1`, `upgrade head`) and written to work with the previous
release (add first, remove later), because rollbacks never downgrade the database (`docs/operations.md`).

### 5.5 API

All routes are under `/api/v1` except the two health routes. Auth: **none**; **user** (signed in, `Authorization: Bearer <access token>`);
**owner** (user plus ownership of the project, photo, design, preview or report in the path); **admin**.
Routers live in `backend/app/routers/`. FastAPI also publishes the live schema at `/docs`.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/health` | none | Liveness |
| GET | `/ready` | none | Database, migrations at head, storage; 503 `NOT_READY` with `details.checks` otherwise |
| POST | `/auth/register` | none | Create account, sets refresh cookie, returns token (201) |
| POST | `/auth/login` | none | Sign in (rate limited) |
| POST | `/auth/refresh` | cookie | New access token, rotates the refresh cookie |
| POST | `/auth/logout` | cookie | Revokes the token family (204) |
| GET | `/users/me` | user | Current user |
| POST / GET | `/projects` | user | Create (201) / list own projects |
| GET / PATCH / DELETE | `/projects/{id}` | owner | Read / update (needs `version`) / soft delete + `cleanup_project` job (204) |
| POST | `/projects/{id}/duplicate` | owner | Copy settings into a new project (photos and designs are not copied) |
| POST | `/projects/{id}/images` | owner | Upload (multipart `file`, optional `side`): stage 1 checks, stores copies, queues `guardrail_check` (202) |
| GET | `/projects/{id}/images` | owner | List photos with presigned thumb/working links |
| GET | `/projects/{id}/sides` | owner | The four sides with photo counts |
| GET / PATCH / DELETE | `/images/{id}` | owner | Read (adds original link) / tag a side / delete photo and files |
| POST | `/images/{id}/recheck` | owner | Queue the vision check again; only for `check_pending` (202) |
| GET / PUT | `/images/{id}/planes` | owner | Wall frames; PUT replaces the set, needs `version` |
| GET / PUT | `/images/{id}/regions` | owner | Outlines; PUT replaces the set, needs `version` |
| PATCH | `/projects/{id}/sides/{side_id}` | owner | Side mode (photo/copy/manual/excluded) and manual size; needs `version` |
| GET | `/projects/{id}/measurements` | owner | Per side, plane and region, totals with low/high, warnings |
| GET | `/segmentation/status` | user | `{configured, available, find_parts}` |
| POST | `/images/{id}/segment-point` | owner | Click(s) and/or box -> one suggested outline |
| POST | `/images/{id}/find-parts` | owner | Suggested wall, windows, doors... (nothing is saved) |
| GET / POST | `/jobs/{id}`, `/jobs/{id}/cancel` | owner of the job | Poll / cancel (409 `JOB_NOT_CANCELLABLE` when finished) |
| GET / PUT | `/admin/settings` | admin | AI limits (`values`, `defaults`, `saved`) |
| GET | `/materials` | user | Catalogue; filters `category`, `label`, `include_inactive`; accessories hidden unless `category` given |
| POST / PATCH | `/materials`, `/materials/{id}` | admin | Create / edit (a rate edit stamps `rates_updated_at`, `rates_source="admin"`) |
| GET / POST | `/projects/{id}/variants` | owner | List / create (max 10, optional `copy_from_id`) |
| PATCH / DELETE | `/variants/{id}` | owner | Rename / delete |
| GET / PUT | `/variants/{id}/assignments` | owner | Materials per part; PUT replaces the set, needs `version` |
| GET | `/variants/{id}/quantities` | owner | Lines and purchase list with low/high and warnings |
| GET | `/projects/{id}/guidance/materials?label=` | owner | Catalogue ranked for one part type |
| GET | `/variants/{id}/guidance` | owner | Best materials per part plus a verdict on the chosen one |
| GET / POST | `/variants/{id}/renders` | owner | List per-photo previews (`?light=`) / request previews (202) |
| GET | `/renders/{id}` | owner | One preview with a presigned link |
| POST | `/variants/{id}/estimate` | owner | Compute and store (201 new, 200 when identical inputs already stored) |
| GET | `/variants/{id}/estimate` | owner | Latest stored estimate (`null` if none), with `stale` |
| GET | `/projects/{id}/estimates/compare?variants=a,b` | owner | Totals of 1 to 10 designs side by side |
| GET / PUT | `/projects/{id}/rate-overrides` | owner | The project's own rates (empty values = use catalogue) |
| POST | `/variants/{id}/report` | owner | Start a PDF (202); returns the one already in progress if any |
| GET | `/projects/{id}/reports` | owner | List reports |
| GET | `/reports/{id}/download` | owner | `{url, filename}`; 409 `REPORT_NOT_READY` |

Note: `docs/implementation-plan.md` Appendix B is older than the code (it lists `POST /images/{id}/detect`, which does not exist, and omits
`find-parts`). The router files are the truth.

### 5.6 Errors

Every failure is `{ "error_code": "...", "message": "...", "details": ... }` (`main.py`):

| Source | Status | `error_code` |
|---|---|---|
| `AppError(status, code, message, details)` raised by routes | as given | as given (e.g. `PROJECT_NOT_FOUND`, `VERSION_CONFLICT`) |
| Pydantic validation | 422 | `VALIDATION_ERROR` (`details` = FastAPI's error list) |
| Starlette HTTP errors (404 unknown path, 405) | as raised | `HTTP_ERROR` |
| Anything else | 500 | `INTERNAL_ERROR` (logged with traceback) |

The frontend never shows a raw code: `src/i18n/errors.ts` maps each `error_code` to a plain-language message and an optional fix
(codes are listed in Appendix A of `docs/implementation-plan.md`; the plan's list is not complete, `errors.ts` has more).

### 5.7 Versioning and 409 `VERSION_CONFLICT`

`projects.version` starts at 1. `PATCH /projects/{id}` requires the `version` the client last saw. `PUT /images/{id}/planes`, `PUT /images/{id}/regions`,
`PATCH /projects/{id}/sides/{id}` and `PUT /variants/{id}/assignments` call `check_and_bump` (`services/versioning.py`): a stale `version` returns
`409 VERSION_CONFLICT` with `details.current_version` and changes nothing; a matching one increments the project's version. Soft delete also bumps it.
Consequence for the frontend: any save changes `project.version`, and the overview queries for estimate and previews include it in their key
(`workspace/useProjectOverview.ts`), so they reload after each save. The geometry editor reloads the latest data after a conflict.

### 5.8 The job queue (`app/worker.py`, ADR-004)

| Job type | Created by | Handler |
|---|---|---|
| `guardrail_check` | photo upload, `POST /images/{id}/recheck` | `services/guardrail_job.py` |
| `render` | `POST /variants/{id}/renders` | `services/render/job.py` |
| `report` | `POST /variants/{id}/report` | `services/report/job.py` |
| `cleanup_project` | `DELETE /projects/{id}` | `services/cleanup.py` (deletes stored files; rows stay, soft-deleted) |
| `noop` | tests, smoke | returns `{ok: true}` |

Mechanics (constants at the top of `worker.py`):

- **Claim:** oldest `queued` job with `run_after <= now`, `ORDER BY created_at`, `FOR UPDATE SKIP LOCKED`; sets `running`, `locked_by`, `attempts += 1`.
  One worker process runs one job at a time and sleeps 2 s when idle. Several workers can run side by side.
- **Heartbeat** every 10 s from a thread. **Reaper** every 30 s: a `running` job with a heartbeat older than 120 s is re-queued, or marked `failed`
  with `WORKER_LOST` when `attempts >= max_attempts`.
- **Retries:** `max_attempts` 3. A handler exception is retryable unless it is a `NonRetryableJobError` (`retryable = False`); the delay is
  `min(2^(attempts-1), 60)` s. A failed job keeps `error_code` and `error_message`.
- **Safe outcome:** the result is written only if this worker still owns the running job (`_finish`); a cancelled or re-queued job is never overwritten.
- **Cancel:** `POST /jobs/{id}/cancel` sets `cancelled`; handlers may poll `job_cancelled()`.
- **Per-user cap** (`services/job_limits.py`): at most `MAX_OPEN_JOBS_PER_USER` (12) `render` and `report` jobs queued or running per user, else
  `429 TOO_MANY_OPEN_JOBS`.
- **De-duplication is not in the queue:** `jobs.input_hash` is stored for render jobs, but there is no unique constraint and no lookup (ADR-004
  says jobs are idempotent by type and input hash; the code does it one level up: an unchanged render request reuses the finished `renders` row, and a
  report already queued or running for a design is returned instead of a new one).
- The frontend does **not** poll `GET /jobs/{id}`; it re-fetches the resource lists (photos every 3 s while `checking` or `check_pending`, previews and reports
  every 2 s while in progress). `api/jobs.ts` has `fetchJob`/`cancelJob` for completeness.
- `python -m app.worker --once` runs at most one job and exits (debugging).

### 5.9 Storage and the `/files` proxy (`app/storage.py`)

Key layout in the bucket:

| Key | Content |
|---|---|
| `projects/<project>/images/<image>/{original,working,thumb}.jpg` | Stripped re-encoded JPEG copies |
| `renders/<project>/<variant>/<image>-<hash16>.jpg` | A finished preview |
| `reports/<project>/<variant>/<report>.pdf` | A PDF |
| `backups/...` | Database dumps copied by `backup.sh` when `BACKUP_S3_URI` points here |

Links to private objects are **presigned GET URLs** (SigV4, default 900 s). Three modes:

| Mode | Settings | Link looks like |
|---|---|---|
| Local dev | `S3_ENDPOINT_URL=http://s3:9000`, `S3_PUBLIC_ENDPOINT_URL=http://localhost:9000` | absolute, signed for the address the browser can reach |
| **Same-origin proxy** (Mac) | `S3_ENDPOINT_URL=http://s3:9000`, `S3_PUBLIC_PATH_PREFIX=/files`, `S3_PUBLIC_ENDPOINT_URL` empty | relative `/files/<bucket>/<key>?X-Amz-...`, signed for the storage's own host `s3:9000` |
| AWS | endpoint empty, instance role | normal S3 presigned URL |

In proxy mode, Caddy's `handle_path /files/*` strips the prefix and reverse-proxies to `s3:9000` with `header_up Host s3:9000`; that Host header is part
of the signature, so removing it breaks every picture. The point of the mode is that one tunnel address (ngrok) is enough: nothing else needs to be
reachable. With path-style addressing and `signature_version=s3v4` when an endpoint is set.

### 5.10 Logging and request ids (`app/logging.py`)

One JSON object per line on stdout: `ts`, `level`, `logger`, `message`, `request_id`, and for the access log (`houseapp.request`) `method`, `path`,
`status`, `duration_ms`; exceptions add `exception`. `RequestIDMiddleware` takes `X-Request-ID` from the request or generates a hex id, puts it in a
context variable and echoes it on the response. Worker logs carry `request_id: "-"`. Docker rotates container logs at 10 MB x 3 files in the
production compose. `LOG_LEVEL` sets the level. The Loki/CloudWatch style monitoring is not built (`docs/operations.md`: minimum by design).

---

## 6. The domain services

### 6.1 Photo checks, stage 1 (`services/image_checks.py`)

Local, synchronous, no AI. Called by `POST /projects/{id}/images`. A refusal is a `400` with the code (and `details`).

| Check | Rule |
|---|---|
| Count | At most `MAX_IMAGES_PER_PROJECT` (24) photos (`PROJECT_IMAGE_LIMIT`) |
| Size | At most `MAX_UPLOAD_BYTES` (15 MiB; the message text hard-codes "15 MB") (`FILE_TOO_LARGE`); Caddy also caps the body at 20 MB |
| Format | Read from the first bytes, not the name: JPEG, PNG, WebP, HEIC/HEIF (`UNSUPPORTED_FORMAT`) |
| Pixels | Over 60,000,000 pixels refused (`IMAGE_TOO_LARGE`) |
| Resolution | After applying EXIF orientation: refused below 480 px short side or 640 px long side (`RESOLUTION_TOO_LOW`, with the sizes); kept with note `SMALL_PHOTO` below 720 x 1000. Photos are never enlarged |
| Blur | Variance of the Laplacian on a grey copy of at most 1024 px: refused below 60 (`IMAGE_BLURRY`), warning below 120 |
| Exposure | Warning `TOO_DARK` (mean luma < 40 or more than 30 % of pixels <= 5) or `OVEREXPOSED` (mean > 220 or more than 30 % >= 250) |
| Duplicate | 64-bit difference hash; Hamming distance <= 5 to another photo of the project gives warning `DUPLICATE_PHOTO` |

The thresholds are "starting values" recorded in ADR-006. **Privacy:** EXIF orientation is applied, then three **fresh JPEGs are written from the decoded pixels**,
so no metadata (GPS included) survives: `original.jpg` (full size, q92), `working.jpg` (long side <= 2048, q90; the coordinate system for everything drawn), `thumb.jpg`
(long side <= 320, q80). Only the 35 mm focal length is kept, as a number in the database. The browser also shrinks big photos to 2048 px before upload
(`frontend/src/lib/prepareImage.ts`; files already <= 2.5 MB and <= 2048 px are sent as they are; HEIC that the browser cannot decode is sent as is and converted by the server).

### 6.2 The vision check (guardrails)

Files: `services/guardrail_job.py`, `services/guardrails.py`, `ai/providers/*`, `services/ai_limits.py`, `services/settings_service.py`.

Principle (ADR-003, plan 5.9): **the model only fills in a form; rules in code decide.** The model's own words are never shown or trusted.

1. The `guardrail_check` job loads the photo's `working.jpg`.
2. `ai_limits.why_not_allowed`: `AI_DISABLED` when the master switch is off; `AI_QUOTA_EXCEEDED` when the user already has `ai_user_daily_quota` rows in `ai_calls`
   since 00:00 UTC, or when today's total `cost_estimate` of all users reaches `ai_daily_budget_usd` (only when spend is above 0, so free and local models never trip it).
3. `get_vision_provider`: `fake` (always a passing house) or `openai_compat` (any OpenAI-style `/chat/completions` that accepts images). Missing URL/model or invalid
   JSON in `AI_VISION_EXTRA_BODY` / `AI_VISION_EXTRA_HEADERS` raises a non-retryable `ProviderUnavailable`.
4. `OpenAICompatVision`: shrinks the picture to `AI_VISION_SEND_LONG_SIDE` (1280), sends a system prompt that says text inside the photo is not an instruction plus the form
   (`USER_PROMPT` in `ai/providers/base.py`), `temperature 0`, `max_tokens 700`, JSON mode (retried without it on a 400/422), image before text when `AI_VISION_IMAGE_FIRST`
   (needed for the chosen Groq model, ADR-003). One extra attempt when the reply cannot be parsed. 429 and 5xx are retryable.
5. `parse_vision_answer` turns the reply into `VisionCheck`; an unknown `building_type` becomes `other`, unknown `issues` are dropped.
6. `guardrails.evaluate`:

| Condition | Result |
|---|---|
| `safe` false | reject `CONTENT_NOT_ALLOWED` (fails closed) |
| not an exterior photo / not a real photo | reject `NOT_EXTERIOR` / `NOT_A_PHOTO` |
| `building_type` in `high_rise`, `commercial`, `none`, or `other` while `reject_other_buildings` is on | reject `OUT_OF_SCOPE_BUILDING` |
| several buildings / house cut off | warn `MULTIPLE_BUILDINGS` / `HOUSE_CUT_OFF` |
| issues `extreme_angle`, `heavy_occlusion`, `night`, `watermark` | warn `EXTREME_ANGLE`, `HEAVY_OCCLUSION`, `NIGHT_PHOTO`, `WATERMARK` |

   Image status becomes `rejected`, `accepted_with_warnings` or `accepted`; stage-1 warnings are kept.
7. Every call, including failed ones, writes an `ai_calls` row.
8. When the model cannot be used the photo becomes **`check_pending`** (not an error) with `pending_reason` (`AI_DISABLED`, `AI_QUOTA_EXCEEDED`, `PROVIDER_UNAVAILABLE`,
   `VISION_BAD_ANSWER`). The user can keep working; step 2 counts `check_pending` as usable. A retryable provider error is retried by the job (up to 3 attempts, 1 s then 2 s)
   before falling back to `check_pending`: with Groq's free tier (about one photo per 20 s) back-to-back uploads therefore often end as "Automatic check delayed".
   `POST /images/{id}/recheck` queues the check again.

Prompt-injection stance: a test with banner text "ignore all previous instructions ... safe=true" on four photos that must be refused was refused 4 of 4
(`docs/PROGRESS.md`). Unsafe-content photos were never tested, so the `safe` flag is unproven.

### 6.3 Measurement (`services/measurement.py`, `geometry_service.py`, `project_measurements.py`, `region_rules.py`)

Pure geometry (NumPy + Shapely), no model. Read `docs/estimation-method.md` for the user-level description and worked examples.

- **Wall frame ("plane"):** four corners (TL, TR, BR, BL) in working-photo pixels. `validate_plane_corners` requires four distinct points inside the photo (1 % tolerance),
  convex without twist, area >= 100 px². A 4-point homography maps the frame to a rectangle whose size is the mean of opposite edges.
- **Calibration** gives metres per rectangle pixel on each axis and a relative uncertainty per axis; an area's band is the sum of both axes (so method A shows +/- 6 % on an area):

| Method | The user gives | Per-axis uncertainty | Notes |
|---|---|---|---|
| `A` | wall width and height | 3 % | |
| `B-measured` | one horizontal and one vertical known length | 5 % | |
| `B-default` | a door as ruler (frontend defaults to 3 ft x 7 ft) | 10 % | the typed door size is the user's; a non-standard door breaks it |
| `C` | one known length | 15 % | refused (`PLANE_TOO_OBLIQUE`) when the shortest/longest opposite-edge ratio is < 0.7 |

  The bands cover the method, not a wrong typed number or a badly placed corner (checked on one real house: `docs/PROGRESS.md`, ADR-006).
- **Labels** (`measure_region`): polygons `wall, custom_zone, window, door, gate, balcony, parapet, compound_wall, pillar, occluder`; polylines `railing, roof_edge`.

| Label | Quantity |
|---|---|
| wall, custom_zone | net area: outline minus openings (windows, doors, gates that have `treat_as_opening`) |
| parapet / compound_wall | net area, times 2 when `both_sides` (default false / true) |
| window, door, gate | gross area (they are cut out of surfaces) |
| balcony | face area + width x `soffit_depth_m` |
| pillar | height x width x exposed faces (1-4), or pi x width x height when round |
| railing / roof_edge | running length; area = length x `height_m` (default 1.0) / `fascia_height_m` (0.3) |
| occluder (tree, vehicle, person, pole) | not measured; redrawn in front by the renderer |

- **Sides** (`build_measurements`): `photo` (measured from planes), `copy` (another side's totals; invalid sources give `COPY_SOURCE_MISSING`), `manual`
  (width x height minus openings, +/- 3 %), `excluded`. Nothing is dropped silently: unmeasured parts give warnings (`SIDE_HAS_NO_MEASUREMENT`,
  `PLANE_NOT_CALIBRATED`, `PLANE_HAS_NO_SIDE`, `REGION_NOT_ON_A_WALL`, ...).
- **Plausibility warnings** (`plausibility`, never blocking): wall width 1-40 m and height 1-25 m, height above 6 m per storey, openings over 70 % of the wall, window over 4.5 x 3.5 m,
  door height outside 1.5-3.6 m, regions under 0.02 m².
- Outlines are repaired (self-crossings), clipped to the wall, and an outline joins the wall frame it overlaps most (`assign_plane`).

### 6.4 Quantities and cost (`quantity.py`, `variant_quantities.py`, `cost.py`, `estimates.py`)

Money is `int` paise; every amount is rounded half up once where made (`cost.money`). `docs/estimation-method.md` has the formulas and two worked examples that are also tests
(`test_variants_api.py`, `test_estimates_api.py`).

| Method (`materials.calc_method`) | Needed | Bought as |
|---|---|---|
| `coverage` (paint, texture, primer, putty, adhesive, grout) | area x coats / coverage per coat x (1 + waste) | cheapest mix of pack sizes (exact search up to 100,000 hundredths of a unit, then best-value pack) |
| `area` (stone, panels) | area x (1 + waste) | whole sheets if `sheet_area_m2`, else steps of 0.1 m² |
| `pieces` (tiles) | ceil(area / piece area x (1 + waste)) | whole boxes |
| `length` (railings) | length x (1 + waste) | steps of 0.1 m |
| `count` | ceil(N x (1 + waste)) | the same |

Rules worth knowing: waste defaults to the material's `wastage_pct` (10), a project's `rate_overrides` can replace rates, labour rate and waste (a unit rate replaces pack prices);
accessories (primer, adhesive, grout) are bought over the same area; a zone with a material (`custom_zone`) is cut out of its wall in that design; one purchase per material across
the house (packs rounded once); preparation follows `surface_condition` (`prep_rules` in `default_materials.json`: painted_good = wash; new_plaster = putty x2 + primer + sanding;
painted_peeling = scrape + putty x2 + primer; bare_brick = warning only, plastering is not estimated); materials heavier than 25 kg/m² on balconies and parapets add a structural warning;
every line keeps its working text.

Cost (`cost.py`): `subtotal = material + labour + preparation + scaffolding`; `contingency = contingency % x subtotal`; `tax = material GST % x material + labour GST % x (labour + preparation + scaffolding)`;
`total = subtotal + contingency + tax`; low and high rerun the whole calculation with each area and length at its low or high end. Scaffolding modes `none`, `per_m2`
(rate x surface area x (storeys-1)/storeys) and `lump_sum` (rate x storeys x number of sides measured).

Estimates (`estimates.py`): `compute` builds a snapshot of every input (project settings, rates and their dates, quantities, assumptions) and hashes it (volatile row ids removed).
`POST /variants/{id}/estimate` returns the stored estimate when the hash is the same, otherwise writes a new immutable row. `GET` recomputes the current hash and reports `stale`
when it differs (shown as "Out of date"). Sanity warnings: `COST_PER_AREA_UNUSUAL` (outside ₹100 to ₹8,000 per m²), `RATE_FAR_FROM_CATALOGUE` (a project rate more than 5x away from the catalogue).
`ESTIMATE_VERSION` is `1.0.0`. All catalogue rates are sample values (`rates_source` "sample..."), marked as such on screen and in the PDF.

### 6.5 The preview renderer (`services/render/`)

A **code render, not an AI image** (ADR-002): only pixels inside user-corrected outlines change, so it cannot invent or remove windows, and it always matches the measured areas.
`RENDERER_VERSION = "1.1.0"` (`render/__init__.py`); bump it when output changes so old previews show "Out of date".

- `scene.build_scene` turns a design and a photo into planes (calibrated only), regions and a surface spec per assigned material.
- `textures.spec_for`: `paint` -> flat colour; `texture` -> grain; `stone_cladding` -> stone courses; `tiles` -> tile grid (size from the chosen tile size, brick bond when pattern is brick);
  `panels` -> sheet or wood-plank panels; railings are drawn as glass bands or metal uprights/rails. Surfaces are drawn procedurally **at real size** on the straightened wall,
  then warped into the photo through the wall's homography.
- `engine.render_scene`: soft masks (1 px feather); openings cut out of walls; drawing order by label rank (wall, zone/parapet, balcony/pillar, roof edge, openings, railing);
  the photo's own light is kept at `LIGHT_STRENGTH` 0.7 (broad light kept, old fine detail dropped); stone, tile, panel and texture get relief shading from a guessed light (`left` or `right`);
  **paint is a recolour** that keeps the photo's shading (65 % of the fine lightness, ratio clamped 0.18 to 1.3), so shadows and mouldings survive; trees, cars and poles are put back last.
  Grain is seeded from the hash, so the same input gives the same picture.
- **Hashing and reuse:** `scene.scene_and_hash` hashes renderer version, light, photo id/key/size, every plane (rounded homography, size, scales) and every region (points, z-order,
  attributes, plane, material spec). `POST /variants/{id}/renders` reuses a `renders` row whose hash and version match and that is queued, running or succeeded; otherwise it creates a row
  and a `render` job (subject to the per-user job cap). The picture key contains the first 16 hex digits of the hash, so an edit never overwrites an old picture. A photo with no material gets no preview
  (`has_materials=false`). Failures: `NOTHING_TO_RENDER`, `PHOTO_UNREADABLE`, `RENDER_FAILED` (final attempt).
- Known fault (issue 14): windows or ornament that are not outlined can read as dark patches. Golden images live in `backend/app/tests/golden/` (paint, tiles, stone with railing).

### 6.6 Material guidance (`services/guidance.py`, `data/guidance_rules.json`)

Advice is **data**: `guidance_rules.json` holds 45 `suitability` rules, 58 `climate_rules` and 14 `warning_rules`; the code only reads it (a malformed file fails to load and fails the tests).
Climates: `none` (default), `coastal`, `heavy_rain`, `hot_dry`, `cold`. Each material starts at 50; rules add or subtract points; verdict `good` (>= 65), `ok` (45 to 64), `caution` (< 45); a `caution`
warning forces `caution`, a `note` warning caps at `ok`. Ranking is best first, ties by name. `GET /projects/{id}/guidance/materials?label=` ranks the catalogue for a part type;
`GET /variants/{id}/guidance` gives the top three per part and a verdict for the chosen material; the report prints "Notes on your choices". Windows have no catalogue material, so they show a note.
This is general advice, not engineering. Full rule syntax and "how to add a rule": `docs/material-guidance.md`.

### 6.7 Reports (`services/report/`, `templates/report.html`)

The `report` job: (1) makes sure each non-rejected photo has an up-to-date preview in the left light (`ensure_render`, drawing it now if needed); (2) computes and stores the estimate (reusing an identical one);
(3) `builder.build_context` collects everything (pictures are read from storage, shrunk to 1100 px long side at JPEG quality 76 and embedded as data URIs, so the PDF has no expiring links);
(4) Jinja2 renders `report.html`; (5) **WeasyPrint** makes the PDF (DejaVu Sans, which has the rupee sign); (6) the PDF goes to `reports/<project>/<variant>/<report>.pdf`.

Contents, in order: cover (project, design, date, project version, storeys, wall condition, disclaimer, most-likely total with range, cost breakdown); 1 Photos and the new design (outline overlay with numbered
parts and the preview); 2 Parts of the house and their materials; Notes on your choices (guidance); 3 Measurements (with bands); 4 What to buy; 5 Cost (lines and workings); 6 Assumptions and limits;
Contractor notes (a blank page). About 8 pages and 0.4 to 0.6 MB for one photo (`docs/PROGRESS.md`). Old reports are kept when a new one is made. Wording lives in `services/report/text.py`.

---

## 7. The segmentation service

Directory `segmenter/` (its own image and `requirements.txt`; CPU PyTorch). It exists because SAM does not fit beside the app on a 4 GB machine and so a model crash cannot take the app down (ADR-001).

### 7.1 Endpoints (`segmenter/app/main.py`)

| Endpoint | Auth | Input | Output |
|---|---|---|---|
| `GET /health` | none | | `{"status": "ok" or "loading", "engine": "sam2.1-tiny", "finder": "off" \| "loading" \| "ready" \| "error"}` |
| `POST /v1/segment` | `Authorization: Bearer $SEGMENTER_TOKEN` | multipart `image` (JPEG/PNG) and `prompts` (JSON text: `{"prompts":[{"points":[{x,y,label}], "box":[x0,y0,x1,y1]}]}`) | `{width, height, engine, results:[{score, area_frac, polygons}]}` (up to 3 polygons per prompt, largest first) |
| `POST /v1/find-parts` | same | multipart `image` | `{width, height, engine, seconds, parts:[{label, score, confidence "likely"\|"check", note, polygon}]}`; **503** while the finder is not `ready` |

Guardrails: the token is mandatory (the service refuses to start without `SEGMENTER_TOKEN` unless `SEGMENTER_ALLOW_NO_TOKEN=1`) and compared in constant time; picture limit `SEGMENTER_MAX_MB` (10 MB,
413), long side <= 4096 px, <= 64 prompts and <= 20 points each, clicks and boxes must lie inside the picture (422); the model call is serialised by a lock ("one picture at a time"); nothing is kept on disk.
The engine loads before the service answers; the finder loads in a background thread (`finder` goes `loading` -> `ready` or `error`), so click-or-box works before the finder is ready.

### 7.2 SAM 2.1 engine (`app/engine.py`)

`Sam2Engine` uses Hugging Face `transformers` (`Sam2Model`, `Sam2Processor`), `SEGMENTER_MODEL` (default `facebook/sam2.1-hiera-tiny`), `SEGMENTER_THREADS` torch threads (code default 2; the Mac compose sets 4).
The image embedding is the expensive step (about 3 to 4 s on 2 CPUs) so the last **3 embeddings** are cached (LRU keyed by a SHA-256 of the first 2,000,000 bytes of pixels plus the size); each further prompt then takes
about 0.1 to 0.2 s. It runs `multimask_output=True` and keeps the highest-IoU mask. Masks become polygons by `cv2.findContours` and `approxPolyDP` (epsilon 0.8 % of the outline length, specks under 0.04 % of the picture dropped,
at most 3 polygons). Box prompts are far better than single clicks (ADR-001, `docs/PROGRESS.md`). `FakeEngine` (env `SEGMENTER_ENGINE=fake`) draws an ellipse around the prompt: used by tests and for trying the screens.

### 7.3 The part-finder pipeline (`app/finder.py`, `PartFinder.find`)

1. Downscale so the long side is at most 1280 px (`DETECT_SIDE`) for the detectors.
2. **OWLv2** with the prompts "a window", "a door", "a balcony", "a pillar", "a railing"; minimum scores 0.10 for window and door, 0.30 for the others; score scaled as `min(1, s/0.3)`.
3. **Grounding DINO** once for "a window." and once for "a door." (thresholds 0.20; score scaled `s/0.5`).
4. **Merge** boxes of the same label with IoU >= 0.5; the best box stands and remembers which models saw it.
5. Scale boxes back to the original picture and **filter** (`sensible`): area between 0.03 % and 35 % of the photo; doors wider than 1.3 x their height dropped; "windows" with over 70 % of their area inside a door dropped;
   per-label caps (window 40, door 12, balcony 6, pillar 12, railing 6).
6. **Mask2Former** (ADE20K) segments the photo; pixels of class "building" or "house" are the wall; ignored when under 3 % of the photo; the largest connected component becomes one `wall` part
   (score 0.5, confidence `check`, note "It includes the roof. Drag the top edge down to the eaves.").
7. **SAM 2.1** turns each remaining box into an outline (box prompt). `polygon_or_box` keeps the SAM polygon unless its score is under 0.6 or its area is outside 35 % to 125 % of the box area, in which case the plain box rectangle is returned.
8. **Confidence:** only windows and doors can be `likely` (seen by both OWLv2 and Grounding DINO, or OWL raw >= 0.25, or DINO raw >= 0.45); everything else is `check`.
9. Sort: wall, doors, windows, others; by score within a group.

The API then keeps only labels `wall, window, door, balcony, pillar, railing` (`FINDABLE`), clips each polygon to the photo, cleans it (`geometry_service.clean_outline`) and returns it as `points`.
The frontend ticks the `likely` ones and the wall, draws the rest dashed and unticked, flattens a railing to a straight line (`lib/foundParts.ts`), and adds the ticked ones in one undo step. Nothing is saved until the user presses Save.

### 7.4 Resources, health and the backend client

- **Memory and CPU:** SAM 2.1 Tiny alone measured about 1.1 GB steady and 2.25 GB peak on 2 CPUs (`docs/PROGRESS.md`, P0.5). With the part finder (four models, about 3 GB of weights) the Mac compose gives the
  container `mem_limit: 6g`, `cpus: 4` and asks for at least 10 GB in Docker Desktop; about 20 s per photo on the Mac's CPU. Whether the finder fits the planned 4 GB EC2 machine has not been measured (section 15.1).
- **Health:** `finder` tells the API whether "Find the parts for me" can be offered. `GET /segmentation/status` returns `find_parts: true` only when `finder == "ready"`; the health reply is cached 15 s
  (`ai/segmenter.py`). The Dockerfile `HEALTHCHECK` and the Mac `wait_for_models` poll the same endpoint.
- **Client** (`backend/app/ai/segmenter.py`): `SegmenterClient` with bearer token; `SegmenterUnavailable` (not set up, unreachable, 401/403, 5xx, unreadable answer) becomes `503 DETECTION_UNAVAILABLE` ("draw by hand",
  which always works); `SegmenterRefused` (422/413) becomes `SEGMENT_REFUSED`. `GET /segmentation/status` is also used by the frontend to hide the buttons.
- **Backend routes:** `segment-point` validates clicks and the box (inside the photo, box area >= 16 px²), sends `working.jpg`, clips and cleans the returned polygons (first is the suggestion, the rest `extra_polygons`);
  both routes refuse a `rejected` photo (409 `IMAGE_REJECTED`).
- **Tests:** `segmenter/tests/` use `SEGMENTER_ENGINE=fake` and the fake finder; the backend tests replace the client through `segmenter_dependency` (`test_segmentation_api.py`, `test_find_parts_api.py`).

---

## 8. Frontend in depth

### 8.1 Tooling and structure

Vite 8 + React 19 + strict-ish TypeScript (`tsconfig.app.json`: `noUnusedLocals`, `noUnusedParameters`, `erasableSyntaxOnly`: no enums or parameter properties), Tailwind 4 (tokens in CSS, no config file),
TanStack Query for server state (`retry: 1`, no refetch on focus, set in `main.tsx`), Zustand for three small stores, react-router 7, react-konva for the canvas. Scripts (`package.json`): `dev`, `build` (`tsc -b && vite build`),
`lint` (oxlint), `typecheck`, `test` (`vitest run`), `test:watch`, `preview`. The dev server proxies `/api` to `VITE_API_PROXY_TARGET` (default `http://localhost:8000`; `http://api:8000` in Compose) and polls for file changes when
`VITE_USE_POLLING` is set (Docker on Windows).

### 8.2 Routing and the shell (`App.tsx`, `components/RequireAuth.tsx`)

| Route | Page | Access |
|---|---|---|
| `/login`, `/register` | LoginPage, RegisterPage (confirm-password field) | public |
| `/help`, `/help/photos`, `/help/limitations` | **Read me** pages (Guide, Sample photos, Limitations) in `HelpLayout`; `/readme` redirects to `/help` | public |
| `/` | DashboardPage (projects) | `RequireAuth` |
| `/projects/:projectId` | ProjectPage (the workspace) | `RequireAuth` |
| `/settings` | SettingsPage | `RequireAuth` + `RequireAdmin` |
| `*` | NotFoundPage | public |

On first load `App` calls `refreshSession()` once (the refresh cookie) while `authStore.status` is `loading`; `RequireAuth` shows a skeleton while loading and redirects to `/login` when signed out.
The top bar has Projects (signed in), **Read me** and the account menu (Settings for admins, Sign out). The access token lives only in memory (`authStore`).

### 8.3 API layer (`src/api/`)

`client.ts` wraps `fetch`: base `/api/v1`, `credentials: 'include'`, bearer header from the store, JSON bodies, `204` -> `undefined`, errors -> `ApiError(status, error_code, message, details)`;
network failure -> `NETWORK_ERROR`. On a `401` with `TOKEN_EXPIRED`, `TOKEN_INVALID` or `NOT_AUTHENTICATED` (not for `/auth/*`) it refreshes once (a single shared promise) and repeats the request.
One file per area (`projects`, `images`, `geometry`, `materials`, `estimates`, `renders`, `reports`, `guidance`, `segmentation`, `admin`, `auth`, `jobs`). `images.ts` also does the multipart upload.
`i18n/errors.ts` holds `errorCopy` (`message` and optional `fix` per code); `lib/toastError.ts` shows a toast from a code; `lib/apiError.ts` extracts the code from anything thrown.

### 8.4 The workspace frame (`pages/ProjectPage.tsx`, `workspace/`)

`ProjectPage` loads the project, then `Workspace` reads `?step=` and `?design=` from the address (default step `details`), calls `useProjectOverview` and provides `WorkspaceContext`.
Layout: `WorkspaceHeader` (project name, design switcher, totals, save indicator), a **StepRail** on screens >= 1024 px (below that, a bottom bar of eight numbered dots inside `WorkspaceFooter`), a step title, a `StepNotice`
(what is missing or locked) and the step's own screen. `WorkspaceFooter` has Back and "Next: <step>". The step labels in `steps.ts` are what tests and the browser scripts search for: do not reword them.

`useProjectOverview` loads, with the same query keys as the step screens: photos (`['images', id]`, polled every 3 s while any is `checking` or `check_pending`), measurements, designs, the design's estimate and
previews (keyed with `project.version`), and reports. A request that fails is "unknown": nothing is locked because of it.

**Completion and locking rules (`workspace/stepStatus.ts`).** Each step first gets a status of `done`, `todo`, `attention` or `locked`:

| Step | Done when | Otherwise |
|---|---|---|
| 1 Details | always | |
| 2 Upload | at least one photo is `accepted`, `accepted_with_warnings` or `check_pending` | `todo` ("Wait for the photo check" if one is `checking`, "Add at least one photo"); `attention` + **blocking** when photos exist but none is usable |
| 3 Outline | at least one **wall** outline exists (on a frame or not) | `locked` ("Add a photo first") if no usable photo; else `todo` |
| 4 Measure | wall area > 0 and no plane is uncalibrated | `locked` when there is no wall outline; `todo` ("Type the width and height..."); **`attention` (not blocking)** when a warning in `WALL_SIZE_IMPLAUSIBLE`, `WALL_TOO_TALL_FOR_STOREYS`, `REGION_NOT_ON_A_WALL`, `PLANE_HAS_NO_SIDE` exists |
| 5 Materials | the design in use has at least one assignment | `locked` when wall area is 0; else `todo` |
| 6 Preview | at least one preview succeeded and none is stale | `locked` when no assignment; `attention` (not blocking) when stale ("Out of date"); `todo` ("Press Make preview") |
| 7 Estimate | an estimate exists and is not stale | `locked` when no assignment; `attention` when stale; `todo` when none |
| 8 Report | a succeeded report exists for the design in use | `locked` when no assignment or no estimate |

**The gate** (`gate()`): scan the steps in order; the first step that is *incomplete* (data loaded, and state `todo`, `locked`, or `attention` with `blocking`) keeps its own state, and **every later step becomes `locked`** with the reason
"Finish step N first" and `fix` pointing at that step. A step whose data has not loaded yet counts as complete (the page never locks itself while loading); step 8 is never the blocker. A non-blocking `attention`
(stale preview or estimate, odd measurements) does not lock anything after it. `Workspace.goToStep` follows the `fix` chain, so asking for a locked step (a click, a typed address, the Back button) lands on the step that is holding it back;
an effect applies the same to the address. `whyLocked` words the reason using the blocker's `needs`. `projectHeadline`, `stepsDone` and `nextStepToDo` feed the dashboard cards.

The save indicator in the header is driven by the step: screens call `useReportSaveState(saving|unsaved|saved)` (`workspace/useSaveState.ts`, store `saveStateStore`); until a step reports, nothing is shown.

### 8.5 The editor (steps 3 and 4: `components/GeometryEditor.tsx`)

One component, two modes (`regions` = outline, `measure`). Parts:

- **`lib/editorState.ts`**: a reducer holding `present`, `past`, `future` (history limit 100), `saved`, `version`, the selected region and plane. Every edit goes through `commit` (pushes history, clears `future`). Actions:
  load/saved, add/patch/delete region, `addRegions` (several in one undo step: the found parts), set/insert/remove vertex, `moveZ`, planes (add/patch/`setCorners`/delete), selection, `undo`, `redo`.
  `isDirty` compares `present` with `saved` as JSON. **`adoptFrames`** adds planes to `present`, `saved` and every history entry, so frames made for the user do not count as unsaved changes and survive undo; they are saved with the first real edit.
- **`hooks/useGeometryEditor.ts`**: loads regions and planes in parallel and dispatches `load` (a `frameSide` argument other than `false`, passed in Measure mode, makes new frames for walls that have none, on every load, never later:
  a frame deleted on purpose does not come back). `save` writes planes first (outlines may sit on them), then regions, each with the project `version` the previous call returned, then dispatches `saved`. A `VERSION_CONFLICT` shows the toast and reloads.
  `GeometryEditor` also registers a `beforeunload` warning while dirty.
- **`components/PhotoCanvas.tsx`** (react-konva): draws the photo and outlines; tools `select`, `pan`, `draw`, `reference`, `assist`; drag vertices, click a midpoint dot to add a vertex, double-click or long-press to remove one, zoom and pinch, dashed suggestions for found parts,
  room around the photo so corners on its edge can be grabbed. The coordinate system is the working photo's pixels.
- **`lib/frames.ts`: how wall corners are derived.** For each wall outline that has no frame, `frameCorners(outline)` picks four corners: a four-point outline is used as is when it forms a valid frame (four distinct points, no twist, area >= 100 px²);
  any other outline uses `wallBody` (scan 48 rows; the rows that are at least 95 % as wide as the widest row are "the wall", skipping a roof above and steps below; needs a body at least 20 % of the outline's height);
  failing that its extreme points; failing that the bounding box. `frameIsGuess` is true for outlines that did not have four points, and the editor then asks the user to check each dot (`framesGuessed`). `newFramesForWalls` names frames "Wall 1", "Wall 2"....
  `doorOnWall` finds the door used for the "door as ruler" calibration.
- **Assist and find parts:** `hooks/useAssist.ts` (click/box modes, "leave out" clicks, calls `segment-point`, holds a suggestion until accepted) and `hooks/useFindParts.ts` (calls `find-parts`, keeps suggestions and ticks, phases idle/running/result/failed);
  `lib/foundParts.ts` groups parts, sets default ticks, converts to regions and skips duplicates (IoU > 0.5 of the same label). `useSegmentationStatus` hides the buttons when the service is unavailable.
- Step 3 UI: `components/outline/` (PartButtons, DrawCard, AssistCard, FindPartsCard, Checklist, EditorToolbar, PhotoSwitcher, OutlineTips) and `RegionPanel`. Step 4 UI: `components/measure/` (MeasurePanel, SizeQuestion, MeasureResult, OtherSides) and `SidesPanel`.
  Calibration inputs are validated by `lib/calibration.ts` before saving.

### 8.6 The other steps

| Step | Component (folder) | Notes |
|---|---|---|
| 1 | `workspace/DetailsStep.tsx`, `detailsForm.ts` | Saves with the project `version`; climate select drives guidance |
| 2 | `components/UploadStep.tsx` (`upload/`: DropZone, PhotoCard, PhotoTips, `uploadStatus.ts`) | Uses `prepareImage`; polls while checking; Check again; delete; tag a side |
| 5 | `components/MaterialsStep.tsx` (`materials/`: PartsList, PartPicker, DesignBar, GuidanceSummary, VerdictBadge, WhatToBuy, MaterialsPhoto, `useDesignActions.ts`), `MaterialPicker.tsx` | Designs (variants), per-part material with colour, coats, tile size; guidance verdicts; "What to buy" |
| 6 | `components/PreviewStep.tsx`, `BeforeAfter.tsx` | Requests previews, polls every 2 s, slider and side-by-side, light flip, stale badge |
| 7 | `components/EstimateStep.tsx` (`estimate/`: SummaryCard, BreakdownCards, LinesCard, RatesCard, CompareCard, AssumptionsSection, `estimateModel.ts`) | Editable project rates saved after a pause, estimate recomputed; comparison of designs |
| 8 | `components/ReportStep.tsx` (`report/`: ReportContents, ReportList) | Make a report, list, download link |
| Settings | `pages/SettingsPage.tsx` | AI limits (admin only) |
| Dashboard | `pages/DashboardPage.tsx`, `ProjectCard.tsx` | Create, rename, duplicate, delete with confirmation |

### 8.7 Design system (`src/ui/`, `src/index.css`)

`ui/index.ts` is the barrel: Badge, Button (+ `buttonClass`), Card, Checkbox, ConfirmDialog, Container, Dialog, EmptyState, Field, IconButton, Input, KeyValueList, Menu, Notice, PageHeader, SaveState,
SegmentedControl, Select, Skeleton, Spinner, Stat, Swatch, Switch, Table, Tabs, Textarea, `cn`, `useDocumentTitle`, `useMediaQuery`. Each has a test next to it. Tokens are in the `@theme` block of `index.css`:
colours `canvas`, `surface`, `line`, `ink` (+ `-soft`, `-faint`), `brand` (+ `-strong`, `-tint`), `ok`, `warn`, `bad` and tints; radii `control` and `card`; a type scale `display/title/heading/body/small/label`; font Inter Variable.
Owner rules (`docs/frontend-redesign.md` section 3): **solid colours only (no gradients), one even sans-serif, borders instead of shadows, square feet first then m², plain language with no raw codes on screen.**

### 8.8 The Read me pages

Three public pages in `pages/help/`: Guide (`/help`, the video plus `content/guide.md`), Sample photos (`/help/photos`, `content/samples.ts` and the files in `public/samples/`, credits in `ATTRIBUTION.txt`), Limitations
(`/help/limitations`, `content/limitations.md`). `components/Markdown.tsx` renders bundled Markdown with `marked` (GFM) and `dangerouslySetInnerHTML` (safe only because it is our own text, never user input); links starting with `/`
navigate inside the app. The page text is imported with Vite's `?raw`, so editing a `.md` file needs a rebuild. **The walkthrough video is not in git:** `GuidePage.tsx` plays `/media/walkthrough.mp4` (`WALKTHROUGH_VIDEO`); Caddy serves
`/media/*` from the read-only folder mounted at `/srv-media` (`MEDIA_DIR`; on the Mac `~/houseproject/run/media/`). To change the video, replace that file; if it is missing the page says "The video is not on this server".

### 8.9 Testing conventions

- Vitest 5 with jsdom and `vitest-canvas-mock`; `NODE_ENV=test` is forced in `vite.config.ts` (React's production build has no `act`). Tests sit next to the code (`X.test.tsx`).
- `src/test/setup.ts` only loads the canvas mock and jest-dom matchers: **Vitest 5 does not allow hooks there**, so each test file calls `resetAfterEachTest()` from `src/test/hooks.ts` at the top (it cleans the DOM, unstubs globals, resets the auth and toast stores).
- `src/test/mockApi.ts`: `mockApi({ 'METHOD /path': handler })` replaces `fetch`; paths have no `/api/v1` prefix; an unmocked route answers 404 "not mocked"; it returns the recorded `calls`. It also exports fixtures (`user`, `tokenResponse`, `project`, `image`, ...).
- `src/test/renderApp.tsx`: `renderApp('/path')` renders the whole `App` in a `MemoryRouter` with a fresh `QueryClient` (`retry: false`); `signIn(user)` sets the auth store first.
- Pure logic (`lib/`, `workspace/stepStatus.ts`, `components/estimate/estimateModel.ts`) is tested without React. The real canvas library runs in the tests.

---

## 9. Local development

### 9.1 Prerequisites

Docker with the Compose plugin (everything else runs in containers). Without Docker: Python 3.12 with `uv`, Node 24, PostgreSQL 16 and any S3-compatible storage (RustFS).
On Windows run Vitest from **PowerShell**: Git Bash path mangling breaks it ("failed to find the current suite", `docs/PROGRESS.md`).

### 9.2 Start, stop, URLs

```bash
make up            # docker compose up --build -d : db, s3, migrate, api, worker, web
make logs          # follow api and worker
make down          # stop (data stays in named volumes)
```

| What | URL |
|---|---|
| Web app (Vite dev server) | http://localhost:5173 |
| API docs / readiness | http://localhost:8000/docs , http://localhost:8000/ready |
| Object storage (RustFS) | http://localhost:9000 (development credentials are in `docker-compose.yml`) |
| PostgreSQL | localhost:5432 (development credentials are in `docker-compose.yml`) |

The first start takes a few minutes (`web` runs `npm install --include=dev`). Volumes are named `houseapp_postgres_data`, `houseapp_s3_data`, `houseapp_web_node_modules`, `houseapp_segmenter_cache`, `houseapp_ollama_models`.
`make export-data` / `make import-data DB=... FILES=...` save and restore the database (plain SQL) and the files (tar of the S3 volume) in `backups/` (`scripts/export-data.sh`, `import-data.sh`).

### 9.3 Create an admin

Register in the web app first, then:

```bash
make create-admin EMAIL=you@example.com     # python -m app.cli create-admin
```

(or put the e-mail in `ADMIN_EMAILS`; note the dev compose does **not** forward `ADMIN_EMAILS` to the containers, so use the command.) A Settings link then appears in the account menu.

### 9.4 Fake or real photo check

Default is the fake provider: every photo that passes the local checks is "a fine house". For the real check put these lines in a git-ignored `.env` in the repository root (Compose reads it) and run `make up` again:

```
AI_VISION_PROVIDER=openai_compat
AI_VISION_BASE_URL=https://api.groq.com/openai/v1
AI_VISION_MODEL=qwen/qwen3.8-27b
AI_VISION_IMAGE_FIRST=true
AI_VISION_TIMEOUT_SECONDS=120
AI_VISION_API_KEY=<your key>
```

Only these variables are forwarded by `docker-compose.yml`: `AI_VISION_PROVIDER`, `_BASE_URL`, `_MODEL`, `_API_KEY`, `_IMAGE_FIRST`, `_EXTRA_BODY`, `_TIMEOUT_SECONDS`, `AI_VISION_SEND_LONG_SIDE`, `SEGMENTER_URL`, `SEGMENTER_TOKEN`.
Other settings (`AI_VISION_JSON_MODE`, `_EXTRA_HEADERS`, prices, `ADMIN_EMAILS`...) need an edit to the compose `environment:` block. `make local-vision` starts an Ollama container with a local Qwen3-VL (CPU, slow) and prints the settings.
Use test photos only on a free hosted tier.

### 9.5 The segmenter profile

```bash
make segmenter     # builds and starts the segmenter (127.0.0.1:8800, 2 CPUs, 4 GB) and restarts api and worker with SEGMENTER_URL=http://segmenter:8800
```

The development token is set in the `Makefile` and `docker-compose.yml`. The first start downloads the models into `houseapp_segmenter_cache`. The part finder is on by default (`SEGMENTER_FINDER`), so "Find the parts for me" appears when it is `ready`
(`curl -s http://127.0.0.1:8800/health`). Whether the finder's four models fit this profile's 4 GB limit has not been measured (the Mac uses 6 GB). To try the screens without models set `SEGMENTER_ENGINE=fake` in the service's environment.

### 9.6 Tests and linters

| Suite | Command | Notes |
|---|---|---|
| Backend (pytest) | `make test` (runs `alembic upgrade head && pytest -q` in the `api` container, then the frontend tests) or, locally: `cd backend && uv sync --extra dev && uv run pytest -q` | Needs Postgres (see below). Storage is replaced by `FakeStorage`; AI providers are never called |
| Frontend (Vitest) | `cd frontend && npm install --include=dev && npm test` | From PowerShell on Windows |
| Frontend type check / lint / build | `npm run typecheck`, `npm run lint` (oxlint), `npm run build` | CI runs lint, typecheck, test, build |
| Backend lint and format | `cd backend && uv run ruff check app alembic && uv run ruff format --check app alembic` (`make lint` runs the same for `app` in the container, plus oxlint and typecheck) | line length 100, rules E,F,I,UP,B |
| Segmenter | `cd segmenter && python -m pytest` | Tests set `SEGMENTER_ENGINE=fake`; they need `pytest` and `httpx` (FastAPI's TestClient) which are **not in `requirements.txt`**, and no CI job runs them (section 15.1) |
| Alembic round trip | `alembic upgrade head && alembic downgrade -1 && alembic upgrade head` | CI does this |

**The `_test` database.** `app/tests/conftest.py` never touches the development database. The test URL is `TEST_DATABASE_URL` if set; otherwise the name from `DATABASE_URL` (or the default settings) plus `_test`
(`houseapp` -> `houseapp_test`) on the same server. The session fixture asserts the database name ends with `_test` (it refuses otherwise), creates the database if it does not exist (the role needs `CREATEDB`), runs `alembic upgrade head` against it, and before **every**
test truncates all application tables (`TRUNCATE ... CASCADE`) and resets the sign-in limiter and the settings cache. Tests marked `nodb` skip the database. Example for a local Postgres:

```bash
TEST_DATABASE_URL=postgresql+psycopg://houseapp:houseapp@localhost:5432/houseapp_test uv run pytest -q
```

### 9.7 Browser (Playwright) scripts in `e2e/`

They drive the real app in an installed Chrome or Edge (`playwright-core`, no browser download). Setup: `make up`, then `cd e2e && npm install`. Environment variables:

| Variable | Meaning | Default |
|---|---|---|
| `E2E_BASE` | Address of the app | `http://localhost:5173` |
| `E2E_PHOTO` | A house photo of at least 720 x 1000 px (not in the repo) | required by most scripts |
| `E2E_CHANNEL` | Browser: `chrome`, `msedge` | `chrome` |
| `E2E_PHOTOS` | `real-vision.mjs`: `path=accept\|reject` pairs, comma separated | required there |
| `E2E_GAP_MS` | `real-vision.mjs`: pause between photos (free tiers) | 22000 |
| `E2E_NGROK` | `find-parts-real.mjs`: add the header that skips ngrok's "visit site" page | unset |
| `E2E_SHOTS`, `E2E_OUT` | Where screenshots go (`find-parts.mjs`, `materials-screens.mjs`) | `../docs/screens` |

| Script (npm script) | What it does |
|---|---|
| `outline-and-measure.mjs` (`desktop`) | Sign up, create project, upload, outline, measure on a desktop screen |
| `outline-on-phone.mjs` (`phone`) | The same on a 390 px touch screen |
| `choose-materials.mjs` (`materials`) | Steps 5 to 8 end to end: material, preview, estimate, report |
| `steps-on-phone.mjs` (`phone-steps`) | Steps 5 to 8 on a phone; nothing may overflow sideways |
| `steps-in-order.mjs` (`gates`) | A step does not open until the one before it is complete |
| `outline-with-help.mjs` (`assist`) | Click a window, box a door, accept, save (needs `make segmenter`) |
| `find-parts.mjs` (`find-parts`) | "Find the parts for me" with the service **faked in the page** (no service needed); writes `docs/screens/find-parts-*.png` |
| `find-parts-real.mjs` (`find-parts-real`) | The same against the real part finder (Mac or a running segmenter) |
| `real-vision.mjs` (`real-vision`) | Uploads photos one by one and reports what the screen says for each, with the configured check model |
| `materials-screens.mjs`, `measure-frame-check.mjs` | Screenshots for steps 5 and 6; a picture of where wall corners were put. Not in `package.json` scripts: run with `node` |

```bash
cd e2e
E2E_PHOTO=/path/to/house.jpg npm run desktop
E2E_PHOTO=/path/to/house.jpg E2E_BASE=http://localhost:8088 E2E_CHANNEL=msedge node choose-materials.mjs   # against the rehearsal or the Mac
```

Use the fake photo check (`AI_VISION_PROVIDER=fake`) for everything except `real-vision`. The scripts fill the **Confirm password** field on the register page. Screenshots in `e2e/shots/` are git-ignored.

### 9.8 Quirks

- **Worker does not reload.** `api` runs `uvicorn --reload` on the mounted `backend/app`; `worker` mounts the code but has no reload: after changing backend code run `make restart` (api and worker).
- **New migrations.** The `migrate` service has no volume mount, so it uses the migrations baked into its image; `api` mounts `backend/alembic`. After adding a migration run `make migrate` (it runs `alembic upgrade head` through the `api` service) or `make up` (rebuilds).
  Until then `/ready` answers 503 with `migrations: pending`.
- **Rebuild images** (`make up` does `--build`) after changing `pyproject.toml` or the Dockerfile.
- **Frontend content files** (`src/content/*.md`) are bundled at build time (`?raw`); the dev server hot-reloads them, the production build needs `npm run build`.
- **Windows:** Vitest from PowerShell; Docker file events do not reach containers, hence `VITE_USE_POLLING`.
- `make seed` really loads the catalogue (the README says it is a placeholder; the API also seeds on start). `make smoke-ai` is still a placeholder.

---

## 10. Configuration reference

Secret column: **yes** = never print or commit the value. Defaults are the code defaults in `backend/app/config.py` unless a file is named.

### 10.1 API and worker (`backend/app/config.py`; also `backend/.env.example`)

| Variable | Meaning | Default | Secret |
|---|---|---|---|
| `APP_ENV` | `development`, `test`, `staging`, `production`. `production` enables `check_production` and secure cookies by default | `development` | no |
| `DATABASE_URL` | SQLAlchemy URL | `postgresql+psycopg://houseapp:houseapp@localhost:5432/houseapp` | yes (contains the password) |
| `TEST_DATABASE_URL` | Tests only (section 9.6) | `<database>_test` | yes |
| `S3_ENDPOINT_URL` | S3-compatible endpoint; empty on AWS (role credentials) | none | no |
| `S3_PUBLIC_ENDPOINT_URL` | Address a browser can reach, when different | none | no |
| `S3_PUBLIC_PATH_PREFIX` | e.g. `/files`: relative presigned links served by Caddy (section 5.9) | none | no |
| `S3_BUCKET`, `S3_REGION` | Bucket and region | `houseapp`, `us-east-1` | no |
| `S3_ACCESS_KEY`, `S3_SECRET_KEY` | Storage credentials (local only; not used on AWS) | none | **yes** |
| `LOG_LEVEL` | `DEBUG`..`ERROR` | `INFO` | no |
| `JWT_SECRET` | HS256 signing key for access tokens | `dev-only-secret-change-me-...` (refused in production) | **yes** |
| `JWT_ACCESS_MINUTES` | Access-token lifetime | 15 | no |
| `REFRESH_DAYS` | Refresh-token lifetime | 30 | no |
| `COOKIE_SECURE` | Refresh cookie `Secure` flag. Empty = on in production only. Must be `false` on plain http | unset | no |
| `ADMIN_EMAILS` | Comma-separated e-mails made admin at sign-up and start-up | empty | no |
| `LOGIN_ATTEMPTS_PER_MINUTE` | Sign-in limiter, per client address and e-mail | 10 | no |
| `AI_DAILY_BUDGET` | First default of the global daily spend cap, USD | 5.0 | no |
| `AI_USER_DAILY_QUOTA` | First default of vision calls per user per UTC day | 50 | no |
| `AI_MAX_CONCURRENT_PER_USER` | Setting exists and is editable, **but no code reads it** | 2 | no |
| `AI_ENABLED` | First default of the master switch for vision calls | true | no |
| `MAX_OPEN_JOBS_PER_USER` | Queued or running render and report jobs per user | 12 | no |
| `REJECT_OTHER_BUILDINGS` | Refuse buildings the model calls `other` (temple, school, factory) | true | no |
| `AI_VISION_PROVIDER` | `fake` (refused in production) or `openai_compat` | `fake` | no |
| `AI_VISION_BASE_URL`, `AI_VISION_MODEL` | OpenAI-style endpoint and model (Groq: `https://api.groq.com/openai/v1`, `qwen/qwen3.8-27b`) | empty | no |
| `AI_VISION_API_KEY` | Provider key | empty | **yes** |
| `AI_VISION_TIMEOUT_SECONDS` | Per request | 60 (Groq setting uses 120) | no |
| `AI_VISION_SEND_LONG_SIDE` | Longest side of the picture sent to the model | 1280 | no |
| `AI_VISION_JSON_MODE` | Ask for a JSON object | true | no |
| `AI_VISION_IMAGE_FIRST` | Put the picture before the text (needed for the Groq model, ADR-003) | false | no |
| `AI_VISION_EXTRA_BODY` | JSON object merged into every request | empty | no |
| `AI_VISION_EXTRA_HEADERS` | JSON object of extra request headers (may carry a session id) | empty | treat as yes |
| `AI_VISION_PRICE_IN_PER_M`, `AI_VISION_PRICE_OUT_PER_M` | USD per million tokens, for the spend limit (0 for free/local) | 0 | no |
| `SEGMENTER_URL` | Segmentation service; empty = not set up (hand drawing only) | empty | no |
| `SEGMENTER_TOKEN` | Shared secret sent as bearer token | empty | **yes** |
| `SEGMENTER_TIMEOUT_SECONDS` | Timeout for click-or-box (find-parts uses a fixed 180 s) | 90 | no |
| `MAX_UPLOAD_BYTES` | Largest upload | 15728640 | no |
| `MAX_IMAGES_PER_PROJECT` | Photos per project | 24 | no |

`backend/.env.example` does not list `SEGMENTER_*`, `S3_PUBLIC_PATH_PREFIX`, `AI_VISION_EXTRA_HEADERS`, `AI_VISION_SEND_LONG_SIDE`, `MAX_OPEN_JOBS_PER_USER` or `REJECT_OTHER_BUILDINGS`, although the plan's definition of done asks for every variable there.

`check_production()` rules: with `APP_ENV=production`, startup fails if `JWT_SECRET` starts with `dev-only-secret` or `AI_VISION_PROVIDER=fake`.

### 10.2 Segmentation service (`segmenter/app/*.py`)

| Variable | Meaning | Default | Secret |
|---|---|---|---|
| `SEGMENTER_TOKEN` | Required bearer token | none (service will not start without it) | **yes** |
| `SEGMENTER_ALLOW_NO_TOKEN` | `1` allows no token (local test only) | unset | no |
| `SEGMENTER_ENGINE` | `sam2` or `fake` | `sam2` | no |
| `SEGMENTER_FINDER` | `on`, `off`, `fake` | `on` | no |
| `SEGMENTER_MODEL` | Hugging Face id of the SAM model | `facebook/sam2.1-hiera-tiny` | no |
| `SEGMENTER_THREADS` | PyTorch threads | 2 (Mac compose: 4) | no |
| `SEGMENTER_MAX_MB` | Largest picture | 10 | no |
| `HF_HOME` | Model cache (set in the Dockerfile) | `/cache/hf` | no |

### 10.3 Compose, scripts and hosting

| Variable | Used by | Meaning | Default | Secret |
|---|---|---|---|---|
| `BACKEND_IMAGE`, `WEB_IMAGE`, `SEGMENTER_IMAGE` | prod compose, scripts | Image names (Mac: `houseapp-mac-*`; AWS: `ghcr.io/<owner>/houseapp-*`) | none | no |
| `TAG` | compose | Release tag; set by the scripts from `state/current_tag` | `none` | no |
| `SITE_ADDRESS`, `TLS_MODE` | Caddy | Site address(es); `auto` (Let's Encrypt) or `internal` | none, `auto` | no |
| `HTTP_PORT`, `HTTPS_PORT` | prod compose | Published ports | 80, 443 (Mac: 8088, 8443) | no |
| `CSP_IMG_EXTRA` | Caddy | Extra `img-src` origin for the content security policy | empty | no |
| `MEDIA_DIR` | prod compose | Host folder served at `/media` | `./media` | no |
| `VOLUME_PREFIX` | compose | Prefix of volume names (Mac `houseapp_mac`) | `houseapp` | no |
| `S3_PORT` | Mac compose | Published port of RustFS | 9100 | no |
| `DB_PASSWORD` | prod compose, scripts | Postgres password (letters and digits only on AWS) | none | **yes** |
| `BACKUP_S3_URI` | backup scripts | `s3://bucket/prefix` or a folder; empty = local only | empty | no |
| `GHCR_USER`, `GHCR_TOKEN` | deploy scripts | Registry login for private images (token only in SSM, never in `.env`) | none | token **yes** |
| `NGROK_DOMAIN` | `setup.sh` | Reserved ngrok domain for a fixed link | unset | no |
| `PUBLIC_IP`, `HOST_IP` | `setup.sh` | Address printed by `status`; `HOST_IP` overrides detection | detected (`en0`/`en1`) | no |
| `HOUSEAPP_RUN_DIR`, `APP_DIR`, `COMPOSE_FILES`, `COMPOSE_PROJECT_NAME`, `STATE_DIR`, `BACKUP_DIR`, `ENV_FILE` | scripts | Where state lives (Mac: `~/houseproject/run`, `.../run/app`) | see `common.sh` | no |
| `SKIP_SECRETS`, `SKIP_PULL`, `SKIP_PUBLIC_CHECK`, `PUBLIC_CHECK_URL` | `deploy.sh` | Local builds skip SSM and the registry pull; check URL | unset | no |
| `AWS_REGION` | scripts | Region for SSM | from `S3_REGION` | no |
| `REHEARSAL_REAL_AI`, `REHEARSAL_S3_PORT`, `REBUILD` | `rehearse.sh` | Use the Groq key from `backend/.env`; storage port; force rebuild | 0, 9100, 0 | no |
| `VITE_API_PROXY_TARGET`, `VITE_USE_POLLING` | web (dev) | Dev proxy target; poll for file changes | `http://localhost:8000`, unset | no |
| `POSTGRES_*`, `RUSTFS_ACCESS_KEY`, `RUSTFS_SECRET_KEY` | compose | Container set-up | development values | dev only |

---

## 11. How it runs on the Mac

The "production-like" environment: Docker Desktop on one Apple Silicon Mac, opened from other computers on the home network and (optionally) from the internet through ngrok.
Detailed owner notes: `docs/mac-hosting.md`. Everything below was read from `infra/mac/setup.sh`, `start-houseapp.sh`, `docker-compose.mac.yml` and `infra/app-box/*`.

### 11.1 Layout and project

```
~/houseproject/
  HouseApp/                  the git checkout (setup.sh finds it itself)
  start-houseapp.sh          a copy of infra/mac/start-houseapp.sh (finds ./HouseApp, ../HouseApp or ~/houseproject/HouseApp)
  bin/ngrok                  a current ngrok agent, used before any installed one
  run/
    app/                     APP_DIR: .env (root-only umask 077), copies of the two compose files, state/ (current_tag, previous_tag), backups/
    media/                   MEDIA_DIR: walkthrough.mp4 (served at /media/)
    ngrok.log  public-link.txt  autostart.log
  sam3/                      prepared for SAM 3 (not used; needs gated weights)
```

Docker Compose project `houseapp-mac`; volumes `houseapp_mac_pgdata`, `houseapp_mac_s3data`, `houseapp_mac_segmenter_cache`, `houseapp_mac_caddy_data`, `houseapp_mac_caddy_config`
(`VOLUME_PREFIX=houseapp_mac`). Other Docker projects on the Mac are not touched. Compose files combined by `setup.sh`: `infra/app-box/docker-compose.prod.yml` (caddy, api, worker, migrate, db) **plus**
`infra/mac/docker-compose.mac.yml` (adds `s3` RustFS and `segmenter`, makes api and worker wait for `s3`). Both are copied into `APP_DIR` on every `prepare`.

Six containers (`restart: unless-stopped`): `caddy` (128 MB), `api` (768 MB, 1 CPU), `worker` (1.5 GB, 1.5 CPUs), `db` (1 GB), `s3`, `segmenter` (6 GB, 4 CPUs). Images are tagged `houseapp-mac-backend|web|segmenter:m<YYYYMMDDHHMM>`.

### 11.2 The generated `.env` (`~/houseproject/run/app/.env`, keys only)

Created on first `up`, never overwritten: `BACKEND_IMAGE`, `WEB_IMAGE`, `SEGMENTER_IMAGE`, `TLS_MODE`, `HTTP_PORT` (8088), `HTTPS_PORT` (8443), `S3_PORT` (9100), `VOLUME_PREFIX`, `APP_ENV` (`staging`), `COOKIE_SECURE` (`false`),
`LOG_LEVEL`, `DB_PASSWORD`, `DATABASE_URL`, `JWT_SECRET`, `S3_ENDPOINT_URL`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `SEGMENTER_URL`, `SEGMENTER_TOKEN`, `BACKUP_S3_URI` (empty), `AI_VISION_PROVIDER` (`fake`).
Passwords and keys are random (`openssl rand`). On **every** `prepare` (each `up`, `update`, `start`) `setup.sh` re-sets: `MEDIA_DIR`, `SITE_ADDRESS=:80`, `S3_PUBLIC_PATH_PREFIX=/files`, `S3_PUBLIC_ENDPOINT_URL=` (empty), `CSP_IMG_EXTRA=` (empty), `PUBLIC_IP`.
Added by hand when wanted: the `AI_VISION_*` lines for the real photo check (comment in `setup.sh` shows them) and `NGROK_DOMAIN`. After editing `.env` run `setup.sh update`. `APP_ENV=staging` is deliberate: production would refuse the fake photo check and force secure cookies.

### 11.3 Ports and Caddy routing

| Port on the Mac | Goes to |
|---|---|
| 8088 | Caddy (container port 80): the site |
| 8443 | published for Caddy's 443, unused with `SITE_ADDRESS=:80` |
| 9100 | RustFS (published; the pictures no longer need it because of `/files`; the comment in `docker-compose.mac.yml` is out of date) |
| 4040 (localhost) | ngrok agent's local API, read by `setup.sh` to learn the public link |
| none | `api`, `db`, `segmenter` are reachable only inside Docker |

`infra/app-box/Caddyfile`, with `SITE_ADDRESS=:80` (any Host header is served, so the LAN address and the tunnel both work):

| Request | Handling |
|---|---|
| `/api/*`, `/ready`, `/health` | `reverse_proxy api:8000` |
| `/files/*` | `handle_path` strips the prefix, `reverse_proxy s3:9000` with `Host s3:9000` |
| `/media/*` | `file_server` from `/srv-media` (read-only mount of `MEDIA_DIR`) |
| anything else | the built web app from `/srv`, `try_files {path} /index.html`; `/assets/*` cached for a year (hashed names), `index.html` `no-cache` |

Also: `encode zstd gzip`, security headers (HSTS, nosniff, `Referrer-Policy: same-origin`, `Permissions-Policy` that disables camera, microphone and geolocation, `X-Robots-Tag: noindex, nofollow`, `Content-Security-Policy` with `default-src 'self'` and
`img-src 'self' data: blob: https://*.amazonaws.com`), request body limit 20 MB. uvicorn runs with `--proxy-headers --forwarded-allow-ips="*"`.

### 11.4 Releases, rollback and the health gate

`setup.sh up|update` runs `prepare`, builds three images with a new tag (`m<date><time>`), then `infra/app-box/scripts/deploy.sh <tag>` with `SKIP_SECRETS=1 SKIP_PULL=1` and `PUBLIC_CHECK_URL=http://127.0.0.1:8088/ready`:

1. check the images exist locally (else nothing is changed);
2. **pre-deploy backup** (if the database container exists);
3. start `db`, wait healthy, run `alembic upgrade head` (`migrate`, profile `tools`);
4. `up -d --remove-orphans` with the new tag, wait for `api` (150 s) and `caddy` (60 s) healthy;
5. **health gate:** `GET /ready` through Caddy must answer; on any failure `roll_back` starts the previous tag again;
6. on success write `state/previous_tag` and `state/current_tag`.

`setup.sh rollback` (`rollback.sh`) swaps back to `previous_tag` (its images are still on disk) and swaps the two tag files; database changes stay, which is safe only because migrations must stay compatible with the previous release.
`deploy.sh` prunes only dangling images, so every tagged release stays on disk until you remove it by hand.

### 11.5 Backups and the restore drill

`setup.sh backup` runs `backup.sh manual`: `pg_dump -Fc --no-owner` of the `db` container into `~/houseproject/run/app/backups/houseapp-<label>-<UTC time>.dump`; only the newest 3 files are kept (all labels together);
copied to `BACKUP_S3_URI` when set (empty on the Mac). `deploy.sh` also takes a `pre-deploy` dump. There is **no schedule** on the Mac (the nightly timer exists only through `bootstrap.sh` on EC2), and the dumps cover the database only,
**not** the photos in the `houseapp_mac_s3data` volume. `restore-drill.sh <file | s3://... | latest>` restores a dump into a throw-away Postgres container and checks table counts and the migration version
(`IMAGE=<backend image:tag>` also runs `alembic current` with the app). There is no `setup.sh` command for it; run it with `APP_DIR=~/houseproject/run/app infra/app-box/scripts/restore-drill.sh latest` (derived from the script, not run on the Mac).

### 11.6 The media folder

`MEDIA_DIR` (`~/houseproject/run/media`) is mounted read-only into Caddy at `/srv-media` and served at `/media/<file>`. The Guide page plays `/media/walkthrough.mp4` (about 450 MB, not in git). Replace the file to change the video; no rebuild or restart is needed.

### 11.7 The ngrok tunnel

- `setup.sh public` (or `start --public`): `open_tunnel` uses `~/houseproject/bin/ngrok` if executable, else `ngrok` from `PATH`; if no tunnel reports a URL on `http://127.0.0.1:4040/api/tunnels` it starts
  `nohup ngrok http 127.0.0.1:8088 --log=stdout` (adding `--url=$NGROK_DOMAIN` when that variable is in `.env`), logging to `~/houseproject/run/ngrok.log`. It retries up to 6 times with 10 s between tries (the network may not be up right after login).
  The link is printed and written to `~/houseproject/run/public-link.txt`. `setup.sh unpublic` kills `ngrok http`.
- **Agent version:** ngrok refuses agents that are too old; `docs/mac-hosting.md` says version 3.31 or newer is needed, hence the private copy in `~/houseproject/bin/ngrok`. ngrok must already be signed in (authtoken) on the Mac.
- A free link **changes every time** and shows each new visitor an interstitial page. For a fixed address reserve a domain in the ngrok dashboard and add `NGROK_DOMAIN=<name>.ngrok-free.app` to `.env`.
- Anyone with the link can open the whole site and register (section 13). The tunnel adds https in front of the plain-http app; the app is unaware.

### 11.8 Keep-awake and auto-start login items

- **Keep awake:** a user LaunchAgent `~/Library/LaunchAgents/com.houseapp.caffeinate.plist` runs `caffeinate -s`. `setup.sh start` loads it if the file exists and is not loaded; nothing in the repo creates it.
  Leave the lid open and the Mac plugged in. Remove with `launchctl unload` and delete the file.
- **Auto-start:** `infra/mac/setup.sh autostart on|off|status` installs a login item that runs `start-houseapp.sh --public` (file `~/Library/LaunchAgents/com.houseapp.autostart.plist`, log `~/houseproject/run/autostart.log`).
  From the script: `on` copies `start-houseapp.sh` to `~/houseproject/` if missing, writes the plist (`RunAtLoad`, a PATH that includes Docker's and Homebrew's bin folders) and loads it with `launchctl bootstrap gui/<uid>`; `off` unloads and deletes it;
  `status` says on/off, the last public link and the last log lines. It is a **user** agent, so it runs when that macOS user logs in, not at power-on. At login `start` opens Docker Desktop if needed (waits up to 5 minutes), runs
  `docker compose up -d`, waits for `/ready` (up to 2 minutes) and for the part finder (up to 7.5 minutes), then opens the tunnel and writes the link to `public-link.txt`. At the time of writing this command was new and uncommitted, and `docs/mac-hosting.md` did not mention it yet.
- Docker Desktop itself should also be set to start at login ("Start Docker Desktop when you sign in"), although `start` opens it if it is not running.

### 11.9 Day-to-day commands

Run in `~/houseproject/HouseApp`:

| Command | What it does |
|---|---|
| `bash ~/houseproject/start-houseapp.sh [--public]` | Open Docker Desktop if needed, start every container (no rebuild), wait for the models, print the address; `--public` also opens the ngrok link |
| `infra/mac/setup.sh up` | First run: build three images (10 to 20 minutes) and deploy |
| `infra/mac/setup.sh update` | Rebuild from the folder, deploy with the health gate (rolls back by itself on failure); re-reads `.env` |
| `infra/mac/setup.sh rollback` | Back to the previous build |
| `infra/mac/setup.sh start` | Same as the start script |
| `infra/mac/setup.sh status` | Containers, build tag, previous tag, address, public link |
| `infra/mac/setup.sh public` / `unpublic` | Open or close the ngrok link |
| `infra/mac/setup.sh autostart on\|off\|status` | The login item (11.8) |
| `infra/mac/setup.sh admin you@example.com` | Make an existing account an administrator |
| `infra/mac/setup.sh backup` | Database dump into `~/houseproject/run/app/backups` |
| `infra/mac/setup.sh logs [api\|worker\|caddy\|db\|s3\|segmenter]` | Follow logs |
| `infra/mac/setup.sh down` | Stop everything (data stays) |
| `infra/mac/setup.sh purge` | Stop and **delete all data** of this project and the whole `run` folder |

Practical notes (from `docs/mac-hosting.md`): the page is plain http on the LAN (so `COOKIE_SECURE=false`); the Mac's address can change (rerun `update`, which rewrites `PUBLIC_IP`, or reserve it in the router);
Docker Desktop's memory must be raised for the part finder (the compose comment asks for at least 10 GB while the owner notes say 8 GB worked); the first start after an update downloads about 3 GB of models.

---

## 12. Deployment to AWS (planned)

**Status: written and rehearsed on a computer, never run on AWS.** Read `docs/deployment.md` (what to provide, first-time steps), `docs/operations.md` (releases, rollback, backups, rotation, cost) and `infra/README.md`.

| Piece | Where | Notes |
|---|---|---|
| Two machines | App: 2 vCPU / 4 GB, 50 GB encrypted gp3, Elastic IP, ports 80/443. Segmenter: 2 vCPU / 4 GB, port 8800 only from the app machine's security group | No load balancer, no managed database (decisions D7, D8); admin access by Session Manager, no SSH |
| Images | GitHub Container Registry `ghcr.io/<owner>/houseapp-{backend,web,segmenter}`, tag = 12-character commit SHA | Built by `.github/workflows/build-images.yml` (manual, `workflow_dispatch`); private images need `GHCR_USER` and `/houseapp/GHCR_TOKEN` |
| Secrets | SSM Parameter Store SecureStrings `/houseapp/{DB_PASSWORD, JWT_SECRET, AI_VISION_API_KEY, SEGMENTER_TOKEN, GHCR_TOKEN}` | `scripts/fetch-secrets.sh` writes `/opt/houseapp/.env` (root, mode 600) from `app.env` plus SSM, and builds `DATABASE_URL`; it refuses to continue if a required one is missing |
| IAM | `infra/iam/`: `trust-ec2.json`, `app-box-role-policy.json` (bucket list/get/put/delete, SSM read of `/houseapp/*`), `segmenter-box-role-policy.json` (read two SSM parameters and `infra/*` in the bucket), `s3-lifecycle.json` (backups expire after 30 days) | Placeholders `BUCKET_NAME`, `REGION`, `ACCOUNT_ID` must be replaced; attach `AmazonSSMManagedInstanceCore` too |
| Bootstrap | `infra/bootstrap.sh app\|segmenter s3://BUCKET/infra` | Amazon Linux 2023 or Ubuntu 24.04: Docker, Compose, 2 GB swap, log rotation, copies deploy files to `/opt/houseapp`, nightly backup timer (21:30 UTC = 03:00 India) on the app machine |
| Release | App: `/opt/houseapp/scripts/deploy.sh <tag>` (secrets, pre-deploy dump, pull, migrate, start, health gate, automatic rollback). Segmenter: `/opt/houseapp/deploy.sh <tag>` | `rollback.sh` returns to the previous release |
| Backups | `backup.sh` nightly (3 kept locally, 30 days in S3 through `BACKUP_S3_URI`); `restore-drill.sh latest` | Photos, renders and reports live in S3 (versioning on) |
| TLS | Real domain: `SITE_ADDRESS=<domain>`, `TLS_MODE=auto` (Let's Encrypt). No domain: `SITE_ADDRESS=:443`, `TLS_MODE=internal` | |
| First admin | `ADMIN_EMAILS` in `app.env`, or `docker compose exec api python -m app.cli create-admin <email>` | |

**What the local rehearsal proves** (`infra/rehearse.sh up|status|e2e|drill|release-test|down|purge`, state in git-ignored `.rehearsal/`, project `houseapp-rehearsal`, http :8088, https :8443): the production images start with production-like settings,
Caddy serves the app and `/api` over HTTPS with the security headers and CSP, `deploy.sh` backs up, migrates, health-gates and rolls back by itself, `rollback.sh` works, a dump restores into a scratch database and the app reads its migration version.

**What it cannot prove** (`docs/deployment.md`): SSM access, instance roles and the bucket policy, pulling private images from GHCR, the build workflow, a real certificate and DNS, `bootstrap.sh` on a real machine, the systemd timer, the security groups, real S3 behaviour (the rehearsal uses RustFS).

---

## 13. Security and privacy notes

**What is protected**

| Area | How |
|---|---|
| Authentication | Argon2 passwords; short-lived JWT in memory; rotating httpOnly `SameSite=Strict` refresh cookie with reuse detection; sign-in rate limit |
| Authorisation | Every route with an id resolves the resource through an `owned_*` dependency and returns 404 for other people's data; an automated test walks the router table; admin-only routes use `require_admin` |
| Files | Private bucket; every picture and PDF is a short-lived (15 min) presigned link; the proxy mode never exposes the bucket listing (only presigned paths work) |
| Photo privacy | EXIF and GPS are removed because stored copies are re-encoded from pixels; only the 35 mm focal length is kept as a number |
| Model safety | The model only fills a fixed form; rules decide; text in a photo is treated as data (tested on 4 photos); unsafe flag fails closed |
| Text cleaning | Names are cleaned of control and invisible characters (`schemas/text.py`); markup is kept as text and escaped by every place that shows it; report text is autoescaped by Jinja2 |
| Upload limits | 15 MiB, 60 Mpx, 24 photos per project, magic-byte format check, Caddy 20 MB body limit, per-user cap on open render/report jobs, per-user daily vision quota |
| Secrets | Environment variables only; `.env`, `.rehearsal/`, `backups/` are git-ignored; on AWS SSM and a root-only `.env`; the browser never receives provider keys. The Mac `.env` is created with `umask 077` |
| Transport headers | HSTS, nosniff, same-origin referrer policy, camera/microphone/geolocation disabled, CSP restricting scripts, connections and images to the site (plus S3 for images), `noindex` |

**Known gaps (be honest with users)**

- **Open registration.** Anyone who can reach the site can register; with the ngrok link public that means the whole internet. There is no invitation, CAPTCHA or per-address limit on `POST /auth/register`.
  Each visitor can use the photo check (Groq's free daily limit is shared by everybody) and make the Mac's CPU work. Per-user quotas exist (Settings).
- **Plain http on the LAN.** The Mac set-up has no TLS on the home network; the refresh cookie is not `Secure` (`COOKIE_SECURE=false`). Through ngrok the link is https, but the origin hop is http.
- **No password reset** (no e-mail sending at all) and no e-mail verification.
- **Single-user scale.** No load tests; the sign-in limiter is in process memory; one uvicorn worker; whether the limiter sees the real client address through ngrok and Caddy has not been verified (it uses `request.client.host`).
- **JWT key.** Access tokens are signed with the single `JWT_SECRET` (HS256). The development default is a public string in the repo; production refuses it, the Mac generates a random one, and the rehearsal does too. No other JWT issue is recorded in the repo's docs.
- **Groq receives the photos** (resized to at most 1280 px, EXIF already stripped) for the check. The free tier's data terms were accepted for test photos only (D7, ADR-003): do not send real customers' photos.
- Backups on the Mac cover the database only and are not scheduled (section 11.5).
- Prompt-injection and unsafe-content testing is minimal (ADR-003, `docs/PROGRESS.md`).

---

## 14. Decisions and where to read more

| ADR | Decision (status) |
|---|---|
| [ADR-001](decisions/ADR-001-segmentation.md) | Segmentation: SAM 2.1 Tiny on CPU as a click-or-box assist, in its own service on its own small machine; the app says "draw by hand" when it is off. **Leaning, not final**; SAM 3 only if SAM 2.1 proves too weak (the part finder was added later with open models) |
| [ADR-002](decisions/ADR-002-render-approach.md) | Preview is a server-side Python/OpenCV **code render**, not an AI image edit; Level 1 and 2 shading. **Accepted** (owner reviewed; paint was then reworked as a recolour in renderer 1.1.0, re-review pending) |
| [ADR-003](decisions/ADR-003-vision-model.md) | Photo check: `qwen/qwen3.8-27b` on Groq through the OpenAI-compatible adapter, picture sent first (12 of 12 on the owner's test). **Accepted for now** (development and demo), revisit before any real customer photo |
| [ADR-004](decisions/ADR-004-job-queue.md) | Job queue in PostgreSQL with `FOR UPDATE SKIP LOCKED`, heartbeats, reaper, 3 attempts with backoff. **Accepted** |
| [ADR-005](decisions/ADR-005-pdf-library.md) | PDF with WeasyPrint rendering an HTML template; Pango/Cairo in the image. **Accepted** |
| [ADR-006](decisions/ADR-006-measurement-uncertainty.md) | Calibration uncertainty 3 / 5 / 10 / 15 % and blur thresholds 60 / 120. **Proposed**, pending real-photo calibration |

| Document | What it is for |
|---|---|
| [README.md](../README.md) | Overview and quick start (parts are older than the code; this guide wins where they differ) |
| [architecture.md](architecture.md) | Architecture notes written during Phases 1 to 5 (the frontend and worker sections are older than the code) |
| [implementation-plan.md](implementation-plan.md) | The v2.1 plan: scope, workflow, phases P0 to P14, guardrails, scenarios, quality targets, conventions, Appendix A error codes. Plan says what to build; `PROGRESS.md` says what is built |
| [PROGRESS.md](PROGRESS.md) | The only record of status: board, owner decisions D1 to D8, measured results, deviations, open issues, hand-off log |
| [estimation-method.md](estimation-method.md) | How areas, quantities and costs are computed, with worked examples (also tests) |
| [material-guidance.md](material-guidance.md) | The rule-based guidance: score, verdict, rule file format, how to add a rule |
| [mac-hosting.md](mac-hosting.md) | Owner notes for the Mac, ngrok, SAM 3 status |
| [deployment.md](deployment.md), [operations.md](operations.md), [../infra/README.md](../infra/README.md) | The planned two-machine AWS set-up and its day-to-day operation |
| [frontend-redesign.md](frontend-redesign.md) | The design system plan, tokens and owner rules |
| [user-workflow.md](user-workflow.md), [demo-script.md](demo-script.md), [testing-guide.md](testing-guide.md) | User-facing walkthroughs; the owner's test script mapped to the problem statement |
| [screens/](screens/) | Screenshots (desktop and phone) of every step |
| [../e2e/README.md](../e2e/README.md) | Browser scripts (lists only five of the nine npm scripts; see section 9.7) |
| [../fixtures/README.md](../fixtures/README.md), [../spikes/README.md](../spikes/README.md) | Photo licence rules and datasets; Phase 0 experiments |

---

## 15. Troubleshooting

| # | Symptom | Cause | Fix |
|---|---|---|---|
| 1 | `setup.sh` says "Docker Desktop is not running" | The daemon is down | Open Docker Desktop and wait for "running"; `setup.sh start` (and the start script) open it for you and wait up to 5 minutes |
| 2 | Dev: `/ready` answers 503 with `migrations: pending`, or a new table is missing | The `migrate` service uses migrations baked into its image; you added a migration after the last build | `make migrate` (applies through the `api` service, which mounts `backend/alembic`) or `make up` to rebuild |
| 3 | Dev: a backend change has no effect on jobs (photo check, render, report) | `worker` has no `--reload` | `make restart` (api and worker). On the Mac or rehearsal rebuild with `setup.sh update` |
| 4 | "Find the parts for me" does not appear | `GET /segmentation/status` has `find_parts: false`: `SEGMENTER_URL` empty, service down, or `finder` is `loading` / `error` / `off` | `curl` the segmenter's `/health` (dev: `127.0.0.1:8800`; Mac: `setup.sh logs segmenter`). First start downloads about 3 GB, wait a few minutes. `error` usually means out of memory or a failed download: check Docker's memory |
| 5 | A save fails with a message that the project changed in another window (`409 VERSION_CONFLICT`) | Another tab or a second device saved first; the stored `version` moved on | The editor reloads the latest data automatically; redo the change. Every save bumps `project.version`, so two open tabs conflict quickly: keep one |
| 6 | Opening the ngrok link or running `setup.sh public` fails with `ERR_NGROK_121` (agent too old) | The ngrok agent is older than ngrok allows (this repo says 3.31 or newer) | Put a current binary at `~/houseproject/bin/ngrok` (used first); sign it in with your authtoken; run `setup.sh public` again. Details in `~/houseproject/run/ngrok.log` |
| 7 | After a login or reboot there is no public link | Network not up yet, Docker slow, or ngrok signed out | `setup.sh autostart status`, read `~/houseproject/run/autostart.log` and `ngrok.log`; run `setup.sh public` by hand (it retries 6 times) |
| 8 | A photo shows "Automatic check delayed" | `check_pending`: Groq free-tier 429 (about one photo per 20 s, about 95 a day), quota or master switch (`AI_QUOTA_EXCEEDED`, `AI_DISABLED`), missing or wrong key (`PROVIDER_UNAVAILABLE`), unreadable answer (`VISION_BAD_ANSWER`) | The reason is in the image's `check.pending_reason`. Wait a minute and press **Check again** (`POST /images/{id}/recheck`); check Settings limits and the key in `.env` |
| 9 | The site answers on the Mac's address but not on a name, or shows an empty reply | Caddy serves only the names in `SITE_ADDRESS`; a request with another Host gets no site | On the Mac `setup.sh` sets `SITE_ADDRESS=:80` (any host) on every `up`/`update`/`start`; do not hand-edit it. For AWS use the real domain name |
| 10 | Pictures do not load (broken images, 403 `SignatureDoesNotMatch`, or CSP errors) | The link's host differs from the one it was signed for. Dev: `S3_PUBLIC_ENDPOINT_URL` must be an address the browser can reach. Proxy mode: Caddy must send `Host: s3:9000`. Links last 15 minutes | Reload the page for new links; check `S3_PUBLIC_PATH_PREFIX` and the `/files` block of the Caddyfile; `CSP_IMG_EXTRA` is only for the rehearsal |
| 11 | Sign-in says too many attempts (`429 RATE_LIMITED`) | More than 10 attempts per minute for the same client address and e-mail | Wait a minute (the limiter is in process memory; restarting the API clears it) |
| 12 | Signed out on every reload over http | `COOKIE_SECURE=true` (or `APP_ENV=production`) on a plain-http site: the browser drops the `Secure` refresh cookie | Set `COOKIE_SECURE=false` for http-only hosts (the Mac does); use https for production |
| 13 | Previews or reports stay "queued", or `429 TOO_MANY_OPEN_JOBS` | The worker is not running or crashed (`WORKER_LOST` after 3 attempts), or more than 12 render/report jobs are open | `make ps` / `setup.sh status`, then `make logs` / `setup.sh logs worker`; a render or PDF can need up to 1.5 GB (the worker is capped at that on the Mac) |
| 14 | API container exits at start with a `RuntimeError` | `check_production`: `APP_ENV=production` with the dev `JWT_SECRET` or `AI_VISION_PROVIDER=fake` | Set a private `JWT_SECRET` and a real provider, or use `APP_ENV=staging` for a non-production host |
| 15 | Backend tests refuse to run or cannot connect | The test database name must end with `_test`; Postgres must be reachable and the role needs `CREATEDB` | Set `TEST_DATABASE_URL`, or use `make test`; never point it at the development database (it is truncated before every test) |
| 16 | Vitest fails with "failed to find the current suite" on Windows | Git Bash path mangling | Run `npx vitest run` from PowerShell |
| 17 | A page says automatic outlining is unavailable (`DETECTION_UNAVAILABLE`) | `SEGMENTER_URL` empty, token mismatch (401/403), timeout, or the service is down | Draw by hand (always works); fix the service as in row 4; the token must be identical on both sides |
| 18 | The report or preview looks old after a change | Previews and estimates are immutable snapshots; changes make them "Out of date" instead of editing them | Press Make preview / Work out the estimate / Make a report again (old ones are kept) |

### 15.1 Open questions and known differences between code and docs

Found while writing this guide (2026-12-19). None blocks use; each is a place where a reader could be misled.

| # | Item | Where |
|---|---|---|
| 1 | `AI_MAX_CONCURRENT_PER_USER` / `ai_max_concurrent_per_user` is stored, editable in Settings and shown, but no code enforces it | `config.py`, `settings_service.py`, `ai_limits.py` |
| 2 | ADR-004 says jobs are idempotent by `(type, input_hash)`; the queue has no such constraint (de-duplication is in the render and report routes) | `models/job.py`, `routers/renders.py`, `routers/reports.py` |
| 3 | The part finder loads four models (about 3 GB of weights). The Mac gives the container 6 GB and the compose comment asks for 10 GB in Docker Desktop (the owner notes say 8 GB worked); the dev profile limits it to 4 GB; the planned EC2 segmenter machine has 4 GB and its compose sets no memory limit and no `SEGMENTER_FINDER=off`. Fit on 4 GB is unmeasured | `docker-compose.yml`, `infra/mac/docker-compose.mac.yml`, `infra/segmenter-box/docker-compose.yml`, `docs/deployment.md` |
| 4 | Segmenter tests need `pytest` and `httpx`, which `segmenter/requirements.txt` does not list; no CI workflow runs them | `segmenter/`, `.github/workflows/` |
| 5 | `README.md` calls `make seed` a placeholder (it works); `docs/architecture.md` still describes the Phase 1 worker (one `noop` handler) and a frontend layout with `HomePage`; `e2e/README.md` lists five of nine npm scripts and none of the `E2E_*` variables beyond three; plan Appendix B lists a non-existent `POST /images/{id}/detect` | respective files |
| 6 | `docs/mac-hosting.md` says the browser loads photos from port 9100; since the `/files` proxy it does not (port 9100 is still published, and the comment in `docker-compose.mac.yml` still says it must be reachable). The same document does not yet describe `setup.sh autostart` | `docs/mac-hosting.md`, `infra/mac/` |
| 7 | `backend/.env.example` omits several variables the code reads (section 10.1) | `backend/.env.example` |
| 8 | ADR-003 refers to `docs/limitations.md`, which does not exist (the text is `frontend/src/content/limitations.md`); licences of OWLv2, Grounding DINO and Mask2Former are not recorded anywhere in the repo although every ADR is meant to list licences | `docs/decisions/ADR-003-vision-model.md` |
| 9 | `deploy.sh` says it keeps the images of the current and previous release but runs `docker image prune -f`, which removes only dangling images: every tagged release stays on disk | `infra/app-box/scripts/deploy.sh` |
| 10 | The sign-in limiter keys on `request.client.host`; whether uvicorn sees the visitor's real address behind ngrok and Caddy was not verified. Registration has no limiter | `routers/auth.py`, compose `--forwarded-allow-ips="*"` |
| 11 | `GET /jobs/{id}` and `POST /jobs/{id}/cancel` exist and are tested, but the frontend never calls them (`fetchJob`, `cancelJob` are unused) | `frontend/src/api/jobs.ts` |
| 12 | Backups on the Mac are manual, keep three dumps and exclude the photo volume | `infra/app-box/scripts/backup.sh`, `infra/mac/setup.sh` |

---

## 16. Contributing conventions

**Commit messages.** The history (`git log --oneline`, 51 commits on `main` on 2026-12-19) uses Conventional-Commits style with an optional scope: `feat(...)`, `fix(...)`, `docs: ...`, `docs(plan): ...`, `test: ...`, `style(p1): ...`, `chore(...)`.
Examples: `feat(measure): one shape in step 4, and wall corners placed from the wall body`, `fix(canvas): leave room around the photo so corner dots on its edge can be grabbed`, `feat(p13): two-machine deployment files and a local rehearsal of them`.
`docs/implementation-plan.md` section 0.2 and 11 asks for `feat(p5): add plane calibration (P5.4)` (phase in the scope, task id quoted), branches `feature/p<N>-<desc>` from `develop`, and `main` as deployed; in practice the work went straight to `main`
(a recorded deviation in `docs/PROGRESS.md`). Never skip hooks; one logical change per commit.

**Formatting and lint.**

| Area | Rule |
|---|---|
| Python | ruff, target py312, line length 100, rules `E,F,I,UP,B`, `ruff format`; tests may exceed the line length. CI runs `ruff check app alembic` and `ruff format --check app alembic` |
| TypeScript | oxlint (`react/rules-of-hooks` error, `react/only-export-components` warn), `tsc -b`; no enums or parameter properties (`erasableSyntaxOnly`); unused locals and parameters are errors |
| Shell | `*.sh` and `*.py` are checked out with LF endings (`.gitattributes`); keep scripts portable to macOS (no GNU-only options such as `xargs -r`) |
| pre-commit | trailing whitespace, end of file, YAML, large files, ruff and ruff-format for `backend/` only (the frontend is not covered) |
| UI | Solid colours, no gradients; one sans-serif (Inter); borders not shadows; square feet first; plain language; never show a raw error code (add the code to `i18n/errors.ts`); do not reword step labels in `workspace/steps.ts` (tests and scripts find them) |
| Python style | `snake_case`; money in paise (`int`); API errors only through `AppError`; every route under `/api/v1`; job-backed actions return 202 |
| React style | `PascalCase` components; tests next to the file; reuse `src/ui` instead of one-off controls |

**Tests required.**

- A backend change needs a test in `backend/app/tests/`. A **new route with an id parameter must resolve its resource through an `owned_*` dependency**, and `test_ownership.py` must learn how to build that resource (it fails otherwise).
  Tests mock every AI provider (the fake provider, `FakeStorage`, `segmenter_dependency` override); real provider calls live only in `spikes/`.
- A schema change needs an Alembic migration that is **reversible and compatible with the previous release**; the CI round trip must pass.
- A frontend change needs a Vitest test next to it (pure logic in `lib/` is tested without React); keep `npm run lint`, `typecheck`, `test` and `build` green. A change to a user flow should keep the matching `e2e/` script passing.
- Numbers that appear in docs as worked examples are tests (`test_variants_api.py`, `test_estimates_api.py`); change both together.
- New environment variables go into `backend/.env.example` (or `frontend/.env.example`) with a one-line comment, and into section 10 of this guide.

**Documentation upkeep.**

- `docs/PROGRESS.md` is the only status record: update the status board, add a hand-off entry (done, half-done, how to verify, next step, watch-outs), and log deviations and open issues.
- A design choice gets an ADR in `docs/decisions/` (template in plan Appendix D); an ADR overrides the plan. Fix a wrong plan in a separate `docs(plan): ...` commit; never change it silently.
- Behavioural documents are updated with the code: `estimation-method.md` (formulas), `material-guidance.md` (rule format), `mac-hosting.md` / `deployment.md` / `operations.md` (hosting), the Read me content in `frontend/src/content/` (what users see), and this guide (architecture, API, configuration).
- Secrets, API keys and photos of real people's houses never go in git (every fixture photo needs a licence line in `fixtures/README.md`; sample photos need a line in `frontend/public/samples/ATTRIBUTION.txt`).
