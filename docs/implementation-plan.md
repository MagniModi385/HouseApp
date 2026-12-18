# AI-Based Exterior House Renovation & Cost Estimation System
## Implementation Plan, version 2

| | |
|---|---|
| **Version** | 2.0 (2026-12-18). Replaces `docs/implementation-plan.md` v1.0 |
| **Repository** | https://github.com/MagniModi385/HouseApp |
| **State of the repo when this plan was written** | Commit `9b79a43`: docs only (problem statement + v1 plan). No code exists yet |
| **Stack (kept from v1)** | FastAPI · PostgreSQL 16 (SQLAlchemy 2 + Alembic) · React + Vite + TypeScript + Tailwind · JWT |
| **Hosting** | One AWS EC2 instance running Docker Compose: Caddy (HTTPS, serves the web app), api, worker and PostgreSQL in a container. S3 holds photos, renders, reports and database backups. Images are built in GitHub Actions and stored in GitHub Container Registry. No ECR, ECS, Fargate, RDS or Amplify (owner's choice, 2026-12-18) |
| **Added in v2** | Background worker (Postgres job queue) · S3-compatible local storage (RustFS; MinIO images were removed in 2026) · geometry layer (OpenCV + Shapely) · segmentation model · canvas region editor (react-konva) |

---

## 0. Read this first (every agent, every session)

### 0.1 Where progress is recorded

- **What to build** is in this plan. **What has been built** is in `docs/PROGRESS.md`, and nowhere else. This plan never records status, so the two can't disagree.
- If `docs/PROGRESS.md` doesn't exist yet, create it from the template in **Appendix C** as the first commit of Phase 0.
- Design decisions go in `docs/decisions/ADR-<nnn>-<topic>.md` (template in Appendix D). Read every ADR before you start a phase: an ADR overrides this plan when they disagree.

### 0.2 How to work

1. Pick the lowest-numbered phase whose dependencies are all **Done** in `docs/PROGRESS.md`. Mark it **In progress**, with your session name and the date, in your first commit.
2. Branch from `develop`: `feature/p<N>-<short-desc>`. Commit as `feat(p5): add plane calibration (P5.4)`, quoting the task IDs.
3. A **task** is Done when its acceptance criteria pass and its tests run in CI. A **phase** is Done when every task is Done or marked **Deferred** with a reason and a target phase.
4. If you deviate from this plan (another library, a changed schema, a skipped task), log it under *Deviations* in `docs/PROGRESS.md`. If it is a design choice, also write an ADR. If the plan itself is wrong, fix it in a separate commit, `docs(plan): …`, and log that too. Never change the plan silently.
5. End **every** session with a hand-off entry, even mid-phase: what is done, what is half-done, how to verify it, and the next step.
6. Never commit secrets, API keys, photos of real people's houses without a licence note, or AI outputs made from users' photos.
7. Tests always mock AI providers. Real provider calls live only in `spikes/` and in the manual `make smoke-ai` target.

### 0.3 Definition of done (applies to every phase)

- [ ] The phase's acceptance criteria are met, and the hand-off says how they were demonstrated (a command, a test name or a screen).
- [ ] Unit and API tests are added and CI is green.
- [ ] Alembic migrations are included and reversible (`alembic downgrade -1` works).
- [ ] New environment variables are in `.env.example` with a one-line comment.
- [ ] The docs listed under the phase are updated.
- [ ] `docs/PROGRESS.md` is updated.

### 0.4 Decisions needed from the project owner

Record the answers in `docs/PROGRESS.md`, under *Owner decisions*. Phases that depend on one cannot finish without it.

| # | Question | Needed by | Default if unanswered |
|---|---|---|---|
| D1 | Target country/region: sets the currency, door/window defaults, tax lines and sample rates | P5, P6, P8 | Configurable; samples labelled "sample values" |
| D2 | Who supplies real material and labour rates, and how often they are updated | P6 | Seed file with sample values and an `updated_at` per rate |
| D3 | Monthly AI spend limit | P3, P10 | Global daily budget variable; AI stops at the limit and the deterministic paths keep working |
| D4 | Is commercial use planned? (Each model's licence must then allow it) | P0 | **Answered 2026-12-18 (owner): no.** Development and demo only; it will not reach users. Non-commercial models and licences are acceptable; still record each model's licence in its ADR |
| D5 | Is video upload required, or are photos enough? (Requirement 5.1 says "media" and "extract clear usable views") | P3 | Photos only in M1; video is a later option (§10) |
| D6 | Do secondary users (contractors, suppliers) need their own access, or only the PDF? | P12 | PDF only in M1 |

---

## 1. What changed from v1 and why

| Area | v1 | v2 | Why |
|---|---|---|---|
| Area measurement | The vision LLM returns `area_m2` | Geometry: the user marks the wall corners and the photo is straightened; scale comes from a known length; areas are computed from outlines, net of openings, with an uncertainty band | A model has no scale from one photo, so v1's areas, quantities and costs were guesses. Requirement 5.5 names reference sizes, perspective and user input |
| Detection | Bounding boxes from Llama 3.2 11B Vision | A segmentation model returns outlines (polygons); an LLM may suggest labels | Walls and railings aren't rectangles; a wall box contains its windows; LLM boxes are imprecise |
| Correcting regions | Mentioned only in the risk table | Phase 5 region editor: draw, edit, relabel, layer, plus click-to-segment | Requirement 5.2 says users must review and adjust. It makes the numbers trustworthy |
| Hidden sides | Not handled | Each side of the house is: photographed, "same as" another side, entered by hand, or excluded with a visible warning | A photo shows one or two sides; repainting covers all of them |
| Redesign image | Text-to-image `flux-dev`, prompt covers walls, windows and railings | A deterministic texture/colour preview inside the outlines is primary and always available; AI realism (Phase 10) starts from that preview, and a structure check rejects outputs that change the house | Text-to-image doesn't keep the house's shape (requirement 5.4), and its picture can contradict the estimate |
| Fallback | Colour the detected boxes | The Phase 7 preview needs no AI at all; manual drawing works when detection is down | v1's fallback needed the vision output it was meant to replace |
| Design variants | One set of materials per project | Project → variants → assignments, renders and estimates; before/after slider | Requirement 5.3: several combinations and switching between them |
| Quantities | `area / coverage × (1 + wastage)` for everything | Calculation by material type: coverage × coats, pieces and boxes, m², running metres; accessories; surface preparation; pack rounding | Tiles, railings and multi-coat paint don't fit one formula |
| Costs | Material + labour per m² | Labour unit per material, preparation, scaffolding, contingency, tax, low–high range, stored snapshot of the rates used | Transparent breakdown (5.7); a report must not change when the catalogue does |
| Projects | No create/list/update/delete endpoints | Phase 2 projects CRUD, ownership check on every route (tested automatically) | The dashboard and "save and re-edit" need it; prevents users reading each other's projects |
| Long AI calls | Synchronous POST | Jobs table + worker; endpoints return `202 {job_id}` | Image generation can take a minute or more; holding the request open ties up API workers and breaks on mobile networks and proxies. Needed for many users at once |
| Hosting | ECR + ECS Fargate + RDS + Amplify | One EC2 instance with Docker Compose (Caddy, api, worker, PostgreSQL), images in GitHub Container Registry, S3 for files and backups (Phase 13) | Owner's choice: simpler and cheaper for a prototype. The plan adds what managed services would have given: backups, restore drills, health-gated deploys with rollback, monitoring |
| Model IDs | Listed as fixed facts | Phase 0 tests candidates and pins models in ADRs | v1 IDs were out of date (e.g. Gemini 1.5 Flash is retired; FLUX on OpenRouter uses `black-forest-labs/flux.2-*` / `flux-3-image` IDs) |
| Guardrails | Three gates with separate vision calls; "standalone house or villa" only | Local checks first, then one combined vision call; warnings vs rejections; low-rise apartments allowed; HEIC accepted; EXIF orientation applied and GPS stripped | Cheaper and faster; v1 contradicted the scope (assumption 7); phone photos |
| Phase order | Frontend only in Phase 8 | Each phase delivers backend + UI together; milestone M1 after Phase 9 is the full prototype | Nothing could be demonstrated end to end until Phase 8 |
| Tests | SQLite in memory | Postgres in CI (service container) | Migrations and Postgres-only types went untested |
| Deliverables | No workflow or method docs | User workflow (§3), estimation method and limitations docs (Phase 14, kept up to date per phase) | Problem statement §9 asks for them |
| Status tracking | "Continue From Here" notes | `docs/PROGRESS.md` status board, task IDs, hand-off log, ADRs | So any agent can see what is done |

---

## 2. Scope

**In scope (from the problem statement):** upload exterior photos; detect and outline building parts; user review and correction; material catalogue; per-region materials; several design variants; realistic redesigned view of the user's own house; surface areas; material quantities with wastage and coverage; costs with editable rates; downloadable report; saved, re-editable projects; many simultaneous users; mobile-friendly UI for non-technical users.

**Milestone M1, the prototype the problem statement asks for:** Phases 0–9. M1 already includes a redesigned view (Phase 7 preview). Phase 10 makes it photo-realistic.

**Out of scope:** interiors, structural calculations, legally binding quotations, high-rise or commercial buildings, roofs themselves (roof edges/fascia are in), plastering or other civil work (flagged, not estimated).

---

## 3. User workflow (problem statement deliverable 2)

The project page is a wizard. Each step can be revisited. A step whose inputs changed shows an **Out of date** badge with a one-click refresh.

| Step | The user | The system |
|---|---|---|
| 1. Create project | Names it; optionally sets storeys, city/region, surface condition (new plaster / painted, good / painted, peeling / bare brick) | Saves defaults used later for rates, preparation and scaffolding |
| 2. Upload | Takes or picks photos (one per side is best), tags each as front/left/right/rear | Compresses in the browser, checks quality and content, explains any problem and how to retake |
| 3. Regions | Reviews the detected outlines, then fixes, adds, relabels or deletes them; taps a surface to auto-outline it | Detects walls, windows, doors, balconies, railings, pillars, parapets, gate, compound wall, roof edge, and trees/cars in front |
| 4. Measure | Drags the four corners of each wall plane; confirms or edits one or two known lengths (door height pre-filled) or types the wall width/height | Straightens each plane, sets scale, shows areas in m² and sq ft with an uncertainty band; asks what to do with sides that have no photo |
| 5. Materials | Picks a material (and colour, coats, tile size) per region, or "apply to all walls"; creates and switches design variants | Shows only materials suitable for each part, with durability/maintenance notes and warnings |
| 6. Preview | Compares original and redesign with a slider; optionally asks for a photo-realistic version | Renders a preview in seconds; the AI version takes up to ~90 s and is checked against the original structure |
| 7. Estimate | Reviews quantities and costs; edits any rate, labour rate or wastage; compares variants | Recalculates instantly; shows each line's formula with numbers, a low–high range and the assumptions |
| 8. Report | Downloads a PDF to discuss with contractors | Builds the PDF from the current, fresh data; keeps earlier reports |

---

## 4. Architecture

```
                 Browser (React SPA: Vite, Tailwind, react-konva)
                                   │ HTTPS, one domain
┌──────────────────────────────────┼────────────────────────────────────┐
│ EC2 instance · Docker Compose    ▼                                    │
│   ┌──────────────────────────────────────────────────────────────┐    │
│   │ caddy: HTTPS certificate (Let's Encrypt) · serves the SPA    │    │
│   │        build · forwards /api/* to the api                    │    │
│   └──────────────────────────────┬───────────────────────────────┘    │
│                                  ▼                                    │
│   ┌──────────────────────────────────────────────────────────────┐    │
│   │ api: FastAPI (uvicorn workers)                               │    │
│   │  auth · projects · images · regions · measurement ·          │    │
│   │  materials · variants · estimates · reports · jobs           │    │
│   └───────┬─────────────────────────────┬────────────────────────┘    │
│           │ SQL                         │ enqueue (jobs table)        │
│           ▼                             ▼                             │
│   ┌──────────────────┐        ┌──────────────────────────────────┐    │
│   │ postgres 16      │◄───────┤ worker (same image,              │    │
│   │ data + jobs      │ SKIP   │  python -m app.worker)           │    │
│   │ volume on EBS    │ LOCKED │  guardrail check · detection ·   │    │
│   └────────┬─────────┘        │  renders · estimate · PDF ·      │    │
│            │ nightly pg_dump  │  cleanup                         │    │
│            │                  └───────┬──────────────────┬───────┘    │
└────────────┼──────────────────────────┼──────────────────┼────────────┘
             ▼                          ▼                  ▼ HTTPS, provider adapters
   ┌─────────────────────────────────────────────┐   AI providers (pinned in ADRs):
   │ S3 bucket (private): photos, renders,       │   vision check/labels,
   │ reports, database backups                   │   segmentation, image edit
   └─────────────────────────────────────────────┘
```

- **api** and **worker** are one Docker image started with different commands. The api also reads and writes S3 (uploads and short-lived download links). On the EC2 instance, S3 is reached with the instance role, so no access keys live on the server.
- **Local development** uses the same layout with an S3-compatible container (RustFS) in place of S3 and the Vite dev server in place of Caddy.
- **Queue:** a `jobs` table polled with `SELECT … FOR UPDATE SKIP LOCKED`. That keeps the service count low for a prototype. ADR-004 may switch to Redis + arq if load requires it.
- **Provider adapters** (`app/ai/providers/`) hide which company runs each model, so a model can be changed through configuration alone.
- **Same origin:** in development the Vite proxy forwards `/api`; in production Caddy serves the web app and forwards `/api/*` on the same domain. That allows an httpOnly refresh cookie and needs no CORS set-up.

---

## 5. Core design

### 5.1 Data model

All IDs are UUIDs. Every table has `created_at`/`updated_at`. User-owned rows are soft-deleted (`deleted_at`), and a cleanup job removes their stored files.

| Table | Key fields | Notes |
|---|---|---|
| `users` | `email` (unique, lower-case), `password_hash`, `name`, `is_admin` | |
| `refresh_tokens` | `user_id`, `token_hash`, `family_id`, `expires_at`, `revoked_at` | Rotated on every use; reusing an old one revokes the family |
| `projects` | `owner_id`, `name`, `storeys`, `region_code`, `currency`, `display_units` (metric/imperial), `surface_condition`, `contingency_pct`, `tax_pct_material`, `tax_pct_labour`, `scaffolding_mode` (none/per_m2/lump_sum), `scaffolding_rate`, `version` | `version` is for optimistic locking (§5.7) |
| `images` | `project_id`, `side_id`, `original_key` (full size, metadata stripped), `working_key` (≤ 2048 px), `thumb_key`, `width`, `height`, `focal_35mm`, `phash`, `status`, `check_result` (codes, messages) | Status: `uploaded → checking → accepted / accepted_with_warnings / rejected / check_pending` |
| `sides` | `project_id`, `name` (front/left/right/rear/other), `mode` (photo/copy/manual/excluded), `copy_of_side_id`, `manual_width_m`, `manual_height_m`, `manual_openings_m2` | One row per side of the house |
| `planes` | `image_id`, `side_id`, `name`, `corners` (4 points, image px, clockwise from top-left), `homography` (3×3), `rect_size`, `calibration` (method, references), `scale_x`, `scale_y` (m/px), `uncertainty_x`, `uncertainty_y`, `status` | A flat wall surface. A photo can have several planes: recessed sections, or two sides in a corner shot |
| `regions` | `image_id`, `plane_id`, `label`, `geometry_type` (polygon/polyline), `points` (image px), `z_order`, `source` (ai/user/ai_edited), `confidence`, `attributes` | Labels and attributes in §5.3 |
| `materials` | `slug`, `name`, `category`, `applicable_labels`, `calc_method`, `unit`, `coverage_m2_per_unit_per_coat`, `default_coats`, `piece_w_m`, `piece_h_m`, `pieces_per_box`, `sheet_area_m2`, `pack_sizes` [{size, price}], `rate_per_unit`, `wastage_pct`, `labour_unit`, `labour_rate`, `accessories` [{material_slug}], `durability_years`, `maintenance`, `suitability`, `weight_kg_m2`, `texture_key`, `texture_size_m`, `swatch_hex`, `region_code`, `rates_updated_at`, `rates_source`, `active` | Accessories (primer, putty, adhesive, grout) are materials too |
| `rate_overrides` | `project_id`, `material_id`, `rate_per_unit`, `labour_rate`, `wastage_pct` (each nullable) | Project-level edits; the catalogue stays untouched |
| `variants` | `project_id`, `name`, `copied_from_id` | At most 10 per project |
| `assignments` | `variant_id`, `region_id` or `side_id` (manual sides), `material_id`, `options` (colour hex/name, coats, tile size, pattern) | Unique per (variant, region) |
| `renders` | `variant_id`, `kind` (preview/ai), `status`, `key`, `input_hash`, `provider`, `model`, `structure_score`, `error_code` | |
| `estimates` | `variant_id`, `input_hash`, `snapshot` (every input used), `lines`, `totals` (incl. low/high) | Immutable once written |
| `reports` | `variant_id`, `estimate_id`, `render_id`, `key` | Old reports are kept |
| `jobs` | `type`, `owner_id`, `project_id`, `payload`, `input_hash`, `status` (queued/running/succeeded/failed/cancelled), `attempts`, `max_attempts`, `run_after`, `locked_by`, `heartbeat_at`, `result`, `error_code`, `error_message` | |
| `ai_calls` | `job_id`, `user_id`, `provider`, `model`, `purpose`, `latency_ms`, `units`, `cost_estimate`, `status` | Spend control and debugging |

### 5.2 Coordinates and units

- Points are stored in **working-image pixels**, after the EXIF orientation has been applied. The working image is the original resized so its long side is at most 2048 px, so every service and the UI share one coordinate system.
- All internal measurements are in **metres**. The display shows m² and sq ft (1 m² = 10.7639 sq ft), and m and ft.
- Money is stored as integers in minor units (paise/cents) with the project currency, which avoids rounding errors.

### 5.3 Region labels and attributes

| Label | Geometry | Attributes (defaults) | Measured as |
|---|---|---|---|
| `wall` | polygon | none | net area |
| `custom_zone` | polygon | none | net area. A user-drawn part of a wall (e.g. stone on the lower half). Layers above the wall |
| `window`, `door`, `gate` | polygon | `treat_as_opening` (true) | subtracted from the surfaces they sit on; their own area if a material is assigned to them |
| `balcony` | polygon | `soffit_depth_m` (0 = front face only) | front-face area + optional soffit (length × depth) |
| `parapet` | polygon | `both_sides` (false) | area, ×2 if both sides |
| `compound_wall` | polygon | `both_sides` (true) | area ×2 if both sides |
| `pillar` | polygon | `shape` (square/round), `exposed_faces` (4 for freestanding, 1–4) | square: h × w × exposed faces; round: π × w × h |
| `railing` | polyline | `height_m` (1.0) | running length; area = length × height for materials priced per m² |
| `roof_edge` | polyline | `fascia_height_m` (0.3) | running length; area = length × fascia height |
| `occluder` | polygon | `kind` (tree/vehicle/person/pole) | not subtracted (the wall behind still exists); drawn on top in renders, so trees stay in front |

### 5.4 Measurement method

For each plane:

1. **Straighten.** Take the 4 corners. The target rectangle W × H uses the average lengths of opposite edges. Compute the homography `H = getPerspectiveTransform(corners → rectangle)`. Every point maps as `p' = H·p`.
2. **Calibrate** with references, each a pair of points plus an axis (horizontal/vertical) and a real length in metres:
   - `scale_x = length_m / |x2' − x1'|` from a horizontal reference; `scale_y = length_m / |y2' − y1'|` from a vertical one.
   - Methods, best first. The uncertainty values are **starting values per axis**; Phase 0 (P0.4) calibrates them on houses with known dimensions and records the results in ADR-006:

| Method | Inputs | Per-axis uncertainty (start) |
|---|---|---|
| A | The user types the plane's real width and height | ±3% |
| B-measured | One horizontal and one vertical length the user measured | ±5% |
| B-default | Standard door width/height (defaults from settings, D1) | ±10% |
| C | One reference; `scale_x = scale_y` | ±15%. Not allowed when the plane is very oblique (ratio of opposite edge lengths < 0.7): A or B is then required |

3. **Area of a region:** shoelace area of its straightened polygon, clipped to the plane rectangle, × `scale_x × scale_y`.
4. **Net area** of region *r*, per variant: straightened geometry of *r*, minus the union of (openings on the same plane that overlap *r*, and regions above *r* in `z_order` on the same plane that have a material assigned in this variant). Shapely does the polygon work; invalid user polygons are repaired with `make_valid`.
5. **Lengths** of polylines: sum over segments of `√((dx·scale_x)² + (dy·scale_y)²)` in straightened space.
6. **Sides:** a `copy` side repeats another side's lines; a `manual` side contributes one wall line, `width × height − openings`; an `excluded` side contributes nothing and is listed in the report's assumptions.
7. **Uncertainty band:** area ± (`uncertainty_x + uncertainty_y`); horizontal length ± `uncertainty_x`. Segmentation errors aren't modelled, which is why the user reviews the outlines.

### 5.5 Quantity method

Each line is one assignment: a region (or manual side) with a material, measured as area A, length L or count N.

| `calc_method` | Used for | Required amount | Purchase amount |
|---|---|---|---|
| `coverage` | paint, texture, primer, putty | `A × coats ÷ coverage_per_coat × (1 + wastage)` | cheapest combination of `pack_sizes` covering it |
| `area` | stone cladding, panels sold per m² | `A × (1 + wastage)` | rounded up to the sale increment, or `ceil(÷ sheet_area)` sheets |
| `pieces` | tiles | `ceil(A ÷ (piece_w × piece_h) × (1 + wastage))` pieces | `ceil(pieces ÷ pieces_per_box)` boxes |
| `length` | railings priced per running metre | `L × (1 + wastage)` | rounded up to 0.1 m |
| `count` | items (caps, lights) | `ceil(N × (1 + wastage))` | same |

- **Accessories:** each listed accessory adds a line over the same area, using its own calculation method (e.g. primer 1 coat, tile adhesive kg/m², grout).
- **Surface preparation** follows the side's or project's surface condition, via `prep_rules` in the seed data. For example, *painted, peeling* adds scraping labour and putty; *new plaster* adds primer. *Bare brick* raises the warning "needs plastering first: not included in this estimate". It isn't estimated, because plastering is civil work.
- Every line keeps its **working**: inputs, formula and result, e.g. `142.3 m² × 2 coats ÷ 12 m²/L × 1.10 = 26.1 L → 2 × 10 L + 2 × 4 L = 28 L`.

### 5.6 Cost method

```
material_cost  = Σ packs × pack_price   (or purchase_qty × rate_per_unit)
labour_cost    = labour_qty × labour_rate, where labour_qty = A (m²), L (m) or pieces, per labour_unit
prep_cost      = from prep_rules
scaffolding    = none | scaffolding_rate × area on storeys above the ground floor | lump sum per storey per side
subtotal       = material + labour + prep + scaffolding
contingency    = contingency_pct × subtotal
tax            = tax_pct_material × material-side amounts + tax_pct_labour × labour-side amounts
grand_total    = subtotal + contingency + tax
low / high     = the whole estimate recomputed with every A and L scaled by (1 − band) and (1 + band)
```

- **Rate priority:** project rate override, then the catalogue rate for the project's region. The snapshot records which applied, the value, and its `rates_updated_at`.
- Totals are shown per category (paint, cladding, tiles, railings, …) and in total. Each total shows the range and the most likely value.

### 5.7 Derived results, staleness and concurrent edits

- Every derived result (render, estimate, report, detection) stores an `input_hash`: SHA-256 of the canonical JSON of everything it was computed from (geometry, attributes, calibration, assignments, rates, settings, model version).
- APIs return `stale: true` when the current inputs hash differently. Editing never deletes downstream results; the UI shows **Out of date**.
- Jobs are idempotent: if a succeeded job has the same `type` and `input_hash`, its result is reused, which also saves AI spend.
- **Optimistic locking:** endpoints that change geometry, assignments or settings take the project `version`. A mismatch returns `409 VERSION_CONFLICT`, and the UI offers to reload. This covers two open tabs or two devices.

### 5.8 Jobs

- `POST` on a job-backed action returns `202 {job_id}`; `GET /api/v1/jobs/{id}` returns `{status, progress, result, error_code}`. The UI polls every 2 s, with backoff.
- The worker takes jobs with `FOR UPDATE SKIP LOCKED`, sends a heartbeat every 10 s, and a reaper re-queues `running` jobs that have gone 2 minutes without one.
- Provider errors (429, 5xx, timeout) are retried with exponential backoff, at most 3 attempts. Validation errors are not retried.
- Limits: at most 2 running AI jobs per user, a per-user daily AI quota, and a global `AI_DAILY_BUDGET` (D3). Past a limit, AI jobs fail with `AI_QUOTA_EXCEEDED` and the UI points to the deterministic preview.
- Users can cancel queued or running jobs.

### 5.9 AI provider layer

- One interface per capability in `app/ai/providers/base.py`: `check_image()`, `suggest_components()`, `segment(prompts | points)`, `edit_image(image, mask?, init_image?, prompt)`.
- Configuration per capability, e.g. `AI_VISION_PROVIDER`, `AI_VISION_MODEL`, `AI_SEGMENT_PROVIDER`, `AI_EDIT_PROVIDER`, `AI_EDIT_MODEL`. Keys come only from environment variables; on the server these are written from SSM Parameter Store at deploy time (P13.3).
- Every call writes an `ai_calls` row. Every structured answer is validated against a Pydantic schema, with one retry on a parse failure, then the job fails.
- **Text inside photos can try to instruct the model** (prompt injection). Model output is only ever parsed into a fixed schema; decisions are made by rules in code, never by model text.
- Check each provider's data terms (ADR-003): user photos must not be used to train their models.

---

## 6. Guardrails (requirement 5.1)

**Stage 1: local and synchronous,** inside the upload request:

| Check | Rule | Result |
|---|---|---|
| File size | ≤ 15 MB (the browser compresses first, so most uploads are ~1–2 MB) | reject `FILE_TOO_LARGE` |
| Format | By magic bytes, not extension: JPEG, PNG, WebP, HEIC/HEIF (converted with `pillow-heif`) | reject `UNSUPPORTED_FORMAT` |
| Decompression bomb | `Image.MAX_IMAGE_PIXELS = 60_000_000` | reject `IMAGE_TOO_LARGE` |
| Orientation and metadata | Apply EXIF orientation; keep the 35 mm focal length; strip all metadata, GPS included, from every stored copy | none |
| Resolution | short side ≥ 720 px and long side ≥ 1000 px (works for portrait and landscape) | reject `RESOLUTION_TOO_LOW` |
| Blur | Laplacian variance on a 1024 px greyscale copy; thresholds from Phase 0, starting at reject < 60 and warn < 120 | reject `IMAGE_BLURRY` / warn |
| Exposure | Mean luminance < 40 or > 220, or > 30% clipped pixels | warn `TOO_DARK` / `OVEREXPOSED` |
| Duplicate | Perceptual hash close to another image in the project | warn `DUPLICATE_PHOTO` |

**Stage 2: one vision call** in the `guardrail_check` job. It returns:

```json
{ "safe": true, "unsafe_reason": null,
  "is_exterior_photo": true, "is_real_photo": true,
  "building_type": "independent_house | bungalow | low_rise_apartment | row_house | high_rise | commercial | other | none",
  "storeys_visible": 2, "house_fully_in_frame": true, "multiple_buildings": false,
  "issues": ["heavy_occlusion", "night", "extreme_angle", "watermark"],
  "confidence": 0.0 }
```

The rules are in code, in `app/services/guardrails.py`:

| Condition | Result |
|---|---|
| `safe = false` | reject `CONTENT_NOT_ALLOWED` (fails closed) |
| `is_exterior_photo = false` | reject `NOT_EXTERIOR` |
| `is_real_photo = false` (sketch, render, screenshot) | reject `NOT_A_PHOTO` |
| `building_type` is `high_rise`, `commercial` or `none` | reject `OUT_OF_SCOPE_BUILDING` |
| `multiple_buildings` | warn; the user marks their own building in Phase 5, and regions outside it are discarded |
| `house_fully_in_frame = false` | warn: parts outside the photo aren't counted |
| `extreme_angle`, `heavy_occlusion`, `night` | warn, with retake advice |
| `watermark` | warn only. Owners may reuse a photo of their own house from a listing |
| Provider unavailable after retries | status `check_pending`, retried later. The user can still draw regions, measure and estimate; AI rendering stays blocked until the check passes |

Every code has a plain-language message and a "how to fix" line in `frontend/src/i18n/errors.ts`, listed in Appendix A.

---

## 7. Phases

Each phase delivers backend **and** UI, so every phase ends with something that can be shown. Dependencies are listed; phases without a dependency between them can run in parallel.

### Phase 0: Spikes and decisions (no product code)

**Depends on:** none. **Goal:** settle the risky choices with evidence before anything is built on them.

| ID | Task |
|---|---|
| P0.1 | Create `docs/PROGRESS.md` from Appendix C; write the owner's answers to §0.4 if available |
| P0.2 | Fixture set in `fixtures/photos/`: at least 20 exterior photos of low-rise houses covering the §8 scenarios (frontal, angled, two-storey, trees/cars in front, row house, corner shot, dusk, under construction, portrait, HEIC). Record source and licence in `fixtures/README.md`. For **at least 5 houses**, record real measurements: plane width/height, door size, window count (ground truth) |
| P0.3 | Hand-label outlines for 10 photos (LabelMe or CVAT polygon JSON) in `fixtures/labels/` |
| P0.4 | Measurement spike `spikes/measure/`: a script that takes corners, references and outlines and returns net wall area; compare methods A, B-measured, B-default and C against the ground truth; record the errors |
| P0.5 | Segmentation spike `spikes/segment/`: compare at least 2 options, e.g. a hosted Grounded-SAM/SAM 2, SAM 2 self-hosted on CPU in the worker, and VLM-only polygons as a baseline. Measure per-label IoU against P0.3, latency, cost per image, licence, and point-prompt support (for P5.2) |
| P0.6 | Image-edit spike `spikes/edit/`: compare at least 2 providers/models in two modes, (a) refine the Phase 7-style preview and (b) masked inpainting. Measure structure preservation (score defined in P10.2) on 5 photos, latency, cost and refusals. **Check the current model IDs on each provider's site**. Candidates in Dec 2026: FLUX.2 / FLUX.3 on OpenRouter, FLUX Kontext on Fireworks, BFL's own API |
| P0.7 | Vision-check spike: a model that returns the §6 schema reliably; test positives and negatives (interior, sketch, high-rise, car only). Use the provider's moderation for unsafe content; never store unsafe test images in the repo |
| P0.8 | Write ADR-001 segmentation, ADR-002 image edit, ADR-003 vision model + data terms, ADR-004 job queue, ADR-005 PDF library, ADR-006 measurement uncertainty and blur thresholds. Each lists licences (D4) |

**Acceptance**
- ADRs merged; each spike has a README and runs with one command.
- Method B-measured is within ±15% of the true net wall area on at least 4 of the 5 ground-truth houses. **If not, revise §5.4 before Phase 5 starts.**

**Docs:** `docs/decisions/*`, `fixtures/README.md`.

### Phase 1: Bootstrap, local stack, CI

**Depends on:** P0.8 (ADR-004 queue, ADR-005 PDF library for the Dockerfile).

| ID | Task |
|---|---|
| P1.1 | Repo layout: `backend/`, `frontend/`, `spikes/`, `fixtures/`, `docs/`, `infra/` |
| P1.2 | Backend skeleton: app factory, Pydantic Settings, JSON logs with request ID, `/health` (alive) and `/ready` (DB + storage), one error format `{error_code, message, details}` |
| P1.3 | SQLAlchemy 2 + Alembic; first migration with `jobs` and `ai_calls` |
| P1.4 | `app/storage.py`: put/get/presign/delete over the S3 API; S3-compatible container (RustFS) in compose; buckets created on start in dev |
| P1.5 | Worker skeleton `python -m app.worker`: queue, heartbeat, reaper, retries, graceful shutdown, a `noop` job type |
| P1.6 | Frontend skeleton: Vite + React + TS + Tailwind, router, TanStack Query, Zustand, API client, error toasts mapped from `error_code`, Vite proxy for `/api` |
| P1.7 | `docker-compose.yml` for development: api, worker, db (Postgres 16, the same major version as production), s3 (RustFS), web. The production compose file follows in P13.2. `Makefile`: `up`, `down`, `test`, `lint`, `migrate`, `seed`, `smoke-ai` |
| P1.8 | CI (GitHub Actions): ruff + pytest against a Postgres service container; eslint + tsc + vitest + build. `.pre-commit-config.yaml` |
| P1.9 | `README.md` run instructions; `.env.example` for backend and frontend |

**Acceptance**
- After a fresh clone, `make up` gives `/ready` 200 and the web app loads.
- A `noop` job runs to `succeeded`; killing the worker mid-job leads to a re-queue by the reaper (test).
- CI is green on a pull request.

**Docs:** `README.md`, `docs/architecture.md` (first version).

### Phase 2: Auth, projects, ownership, app shell

**Depends on:** Phase 1.

| ID | Task |
|---|---|
| P2.1 | `users`, `refresh_tokens`; `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `GET /users/me`. Argon2 or bcrypt; e-mail lower-cased; password ≥ 8 characters; one generic login error; login limited to 10 per minute per IP + e-mail |
| P2.2 | 15-minute JWT access token, kept in memory on the client. Refresh token: random, stored hashed, httpOnly + Secure + SameSite=Strict cookie on `/api/v1/auth`, rotated on use, reuse revokes the family |
| P2.3 | Dependencies `current_user` and `owned_project(project_id)`. The latter returns **404** when the project belongs to someone else. A parametrised test walks the router table, so every current and future project route is checked as user B against user A's project |
| P2.4 | Projects: `POST/GET /projects`, `GET/PATCH/DELETE /projects/{id}` (soft delete + cleanup job), `POST /projects/{id}/duplicate`. Settings fields from §5.1 |
| P2.5 | Frontend: register, login, dashboard (list, create, rename, duplicate, delete with confirmation), project page with wizard steps (later steps disabled until reachable), silent refresh on one 401 |

**Acceptance**
- Register → log in → create two projects → reload, still logged in → log out → the refresh cookie no longer works.
- The ownership test passes for every route.

### Phase 3: Upload, normalisation, guardrails

**Depends on:** Phase 2; ADR-003.

| ID | Task |
|---|---|
| P3.1 | Browser: camera capture on mobile, HEIC allowed, resize to a 2048 px long side and JPEG 0.9 when the browser can decode the file (otherwise upload the original), progress bar, retry on network failure |
| P3.2 | `POST /projects/{id}/images` (multipart): Stage 1 checks; stores stripped original, working copy and thumbnail; creates the image (`checking`) and a `guardrail_check` job; returns `202 {image, job_id}` |
| P3.3 | `guardrail_check` job: Stage 2 via the provider adapter; rules in code; writes `check_result` and status |
| P3.4 | `GET /projects/{id}/images`, `GET /images/{id}` (15-minute presigned URLs), `PATCH /images/{id}` (side), `DELETE /images/{id}` (removes derived data and files) |
| P3.5 | Sides are created automatically (front/left/right/rear); an image is tagged to a side |
| P3.6 | Frontend upload step: a photo-taking guide (stand across the road, whole house in frame, daylight, phone upright and level, one photo per side), a friendly message and fix for each code, "continue anyway" for warnings |

**Acceptance**
- Fixtures: a good photo is accepted; tiny, blurry, interior and sketch photos (mocked AI) are rejected with the right codes.
- HEIC works; a stored file has no GPS EXIF (test); a rotated phone photo displays upright.
- When the provider is down, the image goes to `check_pending` and drawing and measurement are still possible.

**Docs:** `docs/user-workflow.md` (photo guide section).

### Phase 4: Component detection and outlines

**Depends on:** Phase 3; ADR-001.

| ID | Task |
|---|---|
| P4.1 | `POST /images/{id}/detect` → job `detect_components` (needs an accepted image; result reused for the same image and model version) |
| P4.2 | Pipeline per ADR-001: optional label hints → masks per §5.3 label → contours (`findContours` + `approxPolyDP`, tolerance ≈ 0.3% of the image diagonal, ≤ 60 vertices) → railings and roof edges as polylines → drop regions < 0.1% of the image → confidence per region |
| P4.3 | Save regions as `source=ai`. Re-running detection replaces only untouched AI regions; regions the user drew or edited are kept, and the UI asks before re-running |
| P4.4 | Suggested plane: a 4-corner fit of the main wall mask's convex hull, saved as an uncalibrated plane |
| P4.5 | Main building: when the check flagged `multiple_buildings`, the user draws a box around their building, and regions outside it are dropped |
| P4.6 | Privacy: blur `person` occluder regions in the working image used for renders and reports (setting, on by default) |
| P4.7 | Provider down: the job fails with `DETECTION_UNAVAILABLE`; the UI opens the editor empty, so the user can draw everything by hand |

**Acceptance**
- On the 10 labelled fixtures, mean wall IoU and window IoU reach the targets in ADR-001; actual numbers recorded in PROGRESS.
- p95 detection time < 30 s.
- With mocked masks, tests check the polygon conversion, the regions kept on re-detect, and the manual-only path.

### Phase 5: Region editor and measurement (core of the estimate)

**Depends on:** Phase 4; ADR-006.

| ID | Task |
|---|---|
| P5.1 | Canvas editor (react-konva): draw and edit polygons and polylines (add, move, delete vertices; drag a whole shape), change label and attributes, z-order, show/hide by label, undo/redo, zoom/pan. Touch: pinch zoom, long-press a vertex to delete, large handles. Desktop shortcuts |
| P5.2 | Click-to-segment: `POST /images/{id}/segment-point` with one or more points → mask → polygon (if ADR-001's option supports point prompts; otherwise Deferred) |
| P5.3 | Planes: drag the 4 corners; add more planes (recessed or projecting sections; the second side in a corner photo, tagged to its side). Regions join the plane they overlap most; the user can reassign |
| P5.4 | Calibration panel: methods A/B/C (§5.4). Door references pre-filled from a detected door, with defaults from settings (D1); live scale and uncertainty; "Next" is blocked for method C on an oblique plane |
| P5.5 | `app/services/measurement.py`: pure functions for homography, straightening, areas, lengths, label rules (§5.3), and the variant-independent net areas. Cached by hash |
| P5.6 | Sides panel: for each side, choose photo / same as … / manual W × H (+ openings) / excluded. Sides without a photo start as **excluded, with a warning on screen and in the report**; never silently |
| P5.7 | `PUT /images/{id}/regions` and `PUT /images/{id}/planes` (bulk, with project `version`). Validation: ≥ 3 points for polygons, ≥ 2 for polylines, inside the image, repaired with `make_valid` |
| P5.8 | `GET /projects/{id}/measurements`: per side, plane and region the gross area, openings, net area, length, both unit systems and uncertainty |

**Acceptance**
- A user can fix a wrong AI region and add a missing one, on desktop and on a 390 px-wide phone screen.
- Synthetic test: a known rectangle seen through a known homography returns its true area within 0.5%.
- On the ground-truth fixtures, the results fall within ADR-006's bands.
- Editing a region makes existing estimates and renders `stale`.

**Docs:** `docs/estimation-method.md` (measurement part, with a worked example).

### Phase 6: Catalogue, variants, assignments, quantities

**Depends on:** Phase 5.

| ID | Task |
|---|---|
| P6.1 | `materials` table and `data/default_materials.json`: at least 2 materials per category (paint, texture, stone cladding, tiles, panels, glass railing, metal railing) plus accessories (primer, putty, adhesive, grout). Each has units, calculation method, pack sizes, applicable labels, durability, maintenance, weight, texture and swatch, region, `rates_updated_at` and `rates_source`. `prep_rules` in the seed. The UI labels sample rates "sample values" until real ones are loaded (D2) |
| P6.2 | `GET /materials?category=&label=`; admin-only `POST/PATCH /materials` (`is_admin`) |
| P6.3 | Variants: `POST /projects/{id}/variants` (blank or copy), `GET`, `PATCH` (rename), `DELETE` |
| P6.4 | `PUT /variants/{id}/assignments` (bulk, with version). A material not applicable to the region's label is refused with `MATERIAL_NOT_APPLICABLE` (e.g. glass railing on a wall). Warnings: `weight_kg_m2` above the threshold on a balcony or parapet → "check with a structural engineer"; tiles on a parapet top → waterproofing note |
| P6.5 | `app/services/quantity.py`: §5.5 including per-variant layering, accessories, preparation, the bare-brick warning, pack optimisation, and the working shown for each line |
| P6.6 | Frontend: material picker per region (filtered by label), colour picker with named shades, "apply to all walls/pillars/railings", variant tabs (create, copy, switch, rename), quantity table |

**Acceptance**
- Unit tests for every calculation method: area 0, very high wastage, pack rounding, layering (a cladding zone reduces the wall's paint area by exactly its own area), accessories, preparation rules.
- Variants keep separate assignments.

### Phase 7: Preview renderer and before/after (deterministic, always available)

**Depends on:** Phase 6.

| ID | Task |
|---|---|
| P7.1 | `POST /variants/{id}/renders` with `kind=preview` → job; result reused by hash |
| P7.2 | `app/services/preview_renderer.py`: for each assigned region in z-order, build a mask (filled polygon, 1–2 px feather). **Textures:** tile in straightened plane space at real size (`texture_size_m`, using the plane scales), then warp back with the inverse homography, so a 600 × 300 mm tile appears at the right size and perspective. **Paint:** recolour in LAB space, replacing the colour channels and keeping the original lightness variation, so shadows and texture survive. **Railings:** draw a material pattern along the polyline at `height_m`. Occluders are drawn last from the original pixels, so trees stay in front. Output is the working image's size |
| P7.3 | Texture assets: seamless textures per material with their real size and licence, in object storage |
| P7.4 | Frontend: before/after slider, side-by-side, variant switcher, **Out of date** badge |

**Acceptance**
- A 2048 px render takes < 5 s; output dimensions equal the input.
- Shadows are kept: the lightness correlation between the original and recoloured wall area is > 0.8 (test).
- Occluder pixels are unchanged (test); golden-image tests pass with a tolerance.

### Phase 8: Cost estimate and editable rates

**Depends on:** Phase 6 (Phase 7 not required).

| ID | Task |
|---|---|
| P8.1 | `app/services/cost.py`: §5.6, including the low–high range, category totals, tax, contingency, scaffolding, and money in minor units |
| P8.2 | `POST /variants/{id}/estimate` (computes and stores the snapshot, or returns the existing one for the same hash); `GET /variants/{id}/estimate` (latest + `stale`); `PUT /projects/{id}/rate-overrides` (rate, labour rate, wastage; empty = back to the catalogue) |
| P8.3 | `GET /projects/{id}/estimates/compare?variants=a,b` |
| P8.4 | Frontend: table grouped by category; each line expands to its formula with numbers; editable rate cells (debounced recompute); range plus most likely value; a fixed banner, "Advisory estimate, not a quotation"; listed assumptions (excluded sides, default door sizes used, sample rates) |

**Acceptance**
- Editing a rate changes the totals.
- A stored estimate doesn't change when catalogue rates change later (test).
- The worked example in `docs/estimation-method.md` is a test case and matches to the minor unit.

**Docs:** `docs/estimation-method.md` (quantities and costs, with the worked example).

### Phase 9: Report

**Depends on:** Phases 7 and 8; ADR-005.

| ID | Task |
|---|---|
| P9.1 | `POST /variants/{id}/report` → job: refreshes a stale estimate or preview first, renders `templates/report.html`, then converts it to PDF (ADR-005; WeasyPrint needs Pango/Cairo packages in the Dockerfile) |
| P9.2 | Contents: project name, date and version; original photo; redesigned image (labelled "Preview" or "AI-enhanced preview"); outline overlay with numbered regions; materials per region with swatch, durability and maintenance; measurements per side and plane (gross, openings, net, method, uncertainty); quantities with formulas; cost breakdown with range; rates used with their date and source; assumptions; limitations and disclaimer; blank "Contractor notes" page |
| P9.3 | The worker reads images straight from storage (no presigned URLs inside the PDF); images compressed for print; target < 5 MB; `GET /reports/{id}/download` gives a presigned URL |
| P9.4 | Frontend: generate, progress, download, list of earlier reports |

**Acceptance**
- The PDF opens in common viewers; every section is present and images are embedded.
- Regenerating after a change creates a new report and keeps the old one.

### Milestone M1: prototype complete

- Write `docs/demo-script.md`: new account → upload a fixture → fix a region → calibrate with the door → two variants → previews → edit a rate → compare → download the report.
- Run it on desktop and on a phone, and record the screens.
- Check problem statement §9 point by point and note each item's evidence in PROGRESS.

### Phase 10: Photo-realistic AI redesign

**Depends on:** M1; ADR-002.

| ID | Task |
|---|---|
| P10.1 | Edit adapter per ADR-002, with two modes. **Refine:** input = the Phase 7 preview (+ original); instruction to make it photo-realistic without changing geometry; low strength. **Masked inpaint:** per material group, if the provider takes masks. The prompt covers **every** assigned region (part, material, colour/finish), not only walls, windows and railings |
| P10.2 | `app/services/structure_check.py`: (1) edge F1 between Canny edge maps of the original and the result, along all region boundaries; (2) SSIM ≥ threshold on unassigned and occluder areas; (3) same size. Below the threshold (set from P0.6) → result rejected with `AI_RENDER_STRUCTURE_CHANGED`, and the user keeps the preview with an explanation |
| P10.3 | `POST /variants/{id}/renders` with `kind=ai`: needs a passed guardrail check and a fresh preview; quotas and budget (§5.8); idempotent by hash; cancellable |
| P10.4 | The output is labelled "AI-enhanced preview: illustration only; quantities come from the measured regions" in the UI and the report |
| P10.5 | Provider refusal → `AI_RENDER_REFUSED`; timeout → retry, then `AI_RENDER_UNAVAILABLE`; both fall back to the preview |
| P10.6 | Frontend: a "Make photo-realistic" button on a fresh preview, progress, three-way comparison (original / preview / AI) |

**Acceptance**
- Mocked success, failure, refusal and low-score paths are tested.
- Manual smoke run with the real provider on 5 fixtures: at least 4 pass the structure check; p95 < 90 s; cost per render recorded.

### Phase 11: Material guidance (problem B)

**Depends on:** Phase 6. Can run in parallel with Phases 7–10.

| ID | Task |
|---|---|
| P11.1 | Show the catalogue's suitability, durability, maintenance interval and weight in the picker and the report |
| P11.2 | Rule-based recommendations: from the project climate (optional choice: coastal / heavy rain / hot-dry / cold) and the part, rank suitable materials with pros and cons. Warnings, e.g. heavy cladding on a cantilevered balcony, glass railing needs toughened laminated glass, timber panels in heavy rain. Rules in `data/guidance_rules.json` |
| P11.3 | Optional, off by default: an LLM writes a short "why these materials" paragraph from the structured data only; validated to name only catalogue materials and facts |
| P11.4 | Optional, low priority: Three.js swatch viewer (v1's idea). A flat swatch is enough |

**Acceptance:** every part shows at least one recommendation with reasons; warnings appear in the UI and the report.

### Phase 12: Hardening

**Depends on:** M1 (repeat after Phase 10).

| ID | Task |
|---|---|
| P12.1 | Security: upload fuzzing (polyglots, huge dimensions, corrupt files); the ownership test still covers every route; rate limits on auth and AI endpoints; security headers and CSP; `pip-audit` and `npm audit` in CI; JWT secret rotation documented |
| P12.2 | Privacy: account deletion removes projects, images, renders and reports (job); storage lifecycle for renders of inactive projects; privacy notice naming the AI providers that receive photos |
| P12.3 | Concurrency: two-tab edit test for regions, assignments and rates (409 + reload) |
| P12.4 | Performance: the §9.2 targets; load test with 20 concurrent users and mocked AI (k6 or Locust); non-job API p95 < 500 ms |
| P12.5 | Usability: keyboard navigation, contrast, plain-language messages, help tips; a session with 2–3 non-technical people, findings logged |
| P12.6 | Real devices: Android Chrome and iOS Safari: camera upload, touch editing, report download |
| P12.7 | Observability: job duration and failure counts by type, queue age, AI spend per day |

**Acceptance:** every checklist item passes or is logged with a follow-up.

### Phase 13: Deployment on one EC2 instance, backups and monitoring

**Depends on:** Phase 12 (P12.1–P12.4).

Everything runs on **one EC2 instance with Docker Compose**: Caddy, api, worker and PostgreSQL. There is no ECR, ECS, Fargate, RDS, Amplify or load balancer. Because nothing managed does backups, restarts or rollbacks, this phase builds them.

| ID | Task |
|---|---|
| P13.1 | **Host** (Terraform for the few resources, or a step-by-step runbook in `infra/`; ADR-007). One EC2 instance on Ubuntu LTS or Amazon Linux 2023. Size per ADR-001: start at 2 vCPU / 8 GB (e.g. t3.large) if segmentation runs on the CPU in the worker, otherwise 2 vCPU / 4 GB. Encrypted gp3 EBS volume (start at 50 GB) for Docker and the Postgres data. Elastic IP and a DNS A record. Security group: only 80 and 443 open to the internet. Admin access through SSM Session Manager, so no SSH port is open (or port 22 from one admin IP only). Docker Engine + Compose plugin, automatic security updates, Docker log rotation (`json-file`, `max-size`) |
| P13.2 | **Production compose** `docker-compose.prod.yml`. `caddy`: automatic Let's Encrypt certificate; serves the SPA build baked into its image; forwards `/api/*` to the api. `api` and `worker` from the same image. `postgres:16` with its data on a named volume on the EBS disk; **its port is not published**, so only the compose network reaches it; memory settings sized to the instance. Every service has `restart: unless-stopped`, a healthcheck, and CPU/memory limits, so a busy worker can't starve the api (worker concurrency set by environment variable). In production, S3 replaces the local S3-compatible container: a private bucket with public access blocked, encryption and lifecycle rules, reached through the **instance role**, so no access keys are on the host |
| P13.3 | **Secrets**: SSM Parameter Store SecureStrings under `/houseapp/` (DB password, JWT secret, AI keys). `deploy.sh` writes them to `/opt/houseapp/.env` (owner root, mode 600) at deploy time. The instance role can read only `/houseapp/*` and the one bucket. Nothing secret is stored in git, images or compose files |
| P13.4 | **Build and deploy** (GitHub Actions on `main`). Build the api/worker image and the Caddy + SPA image; push both to **GitHub Container Registry**, tagged with the git SHA. Deploy over SSM Run Command (or SSH) by running `deploy.sh <sha>` on the host: (1) `pg_dump` to S3; (2) pull the new images; (3) run migrations, `docker compose run --rm api alembic upgrade head`; (4) restart api, worker and caddy; (5) wait for healthy containers and `/ready`; (6) if any check fails, start the previous tag again (the previous images stay on the host) and report failure. Migrations must work with the previous release too (add first, remove in a later release), so rolling back the app never needs a database downgrade. A deploy causes a few seconds of downtime, which is acceptable for the prototype |
| P13.5 | **Database backups**. Nightly `pg_dump -Fc` to S3 (cron or systemd timer on the host), kept 30 days by a lifecycle rule. Daily EBS snapshots through Data Lifecycle Manager, 7 kept. Targets, written in `docs/operations.md`: data loss at most 24 hours (RPO), service back within about 1 hour (RTO). If less data loss is needed later, add WAL archiving (e.g. WAL-G or pgBackRest) to S3 |
| P13.6 | **Monitoring**. CloudWatch agent ships container logs and host metrics, including memory and disk use (EC2 doesn't report those by default). Alarms: disk > 80%, memory > 90%, a failed instance status check (with the EC2 auto-recover action), an external uptime check on `/ready` (e.g. a Route 53 health check), job failure rate and age of the oldest queued job (log metric filters), an AWS Budgets alarm, and a daily AI spend alarm from `ai_calls` |
| P13.7 | Optional: a smaller staging instance built from the same scripts |

**Acceptance**
- The HTTPS URL runs the demo script end to end.
- A deliberately broken release (failing `/ready`) is rolled back by `deploy.sh` with no manual step.
- **Restore drill:** last night's dump from S3 is restored into a scratch Postgres container, and the app starts against it.
- **Rebuild drill:** a new instance built from the runbook or Terraform, plus the latest backup, serves the app. Record the time taken as the real RTO.
- A port scan from outside shows only 80 and 443; Postgres is unreachable from the internet.
- No secret appears in git, images or compose files.

**Docs:** `docs/operations.md`: deploy, roll back, backup and restore, rebuild the host, rotate keys, costs.

### Phase 14: Documentation and handover

**Depends on:** M1 for the first pass, and the last phase for the final pass. Each phase already updates its docs; this phase checks them against the running system.

| ID | Task |
|---|---|
| P14.1 | `docs/user-workflow.md` with screenshots; `docs/architecture.md`; `docs/estimation-method.md` with the worked example; `docs/limitations.md` (seeded in §9.3); `docs/api.md` (link to the OpenAPI page); `docs/operations.md` |
| P14.2 | Compare the docs with the shipped behaviour; add "as built" notes to this plan where they differ |

---

## 8. Scenarios that are easy to miss

| # | Scenario | What goes wrong | Handling | Phase |
|---|---|---|---|---|
| 1 | Photo taken at an angle | Far walls look smaller, so areas come out low | Plane corners and straightening; method C blocked on oblique planes | P5 |
| 2 | Corner photo showing two sides | Both walls fall into one plane and are measured with one scale | Several planes per photo, each tagged to its side | P5 |
| 3 | Recessed or projecting wall sections | One plane mixes different depths, so the scale is wrong | Extra planes per section | P5 |
| 4 | No photo of the rear or sides | Repainting cost far too low | Sides panel: same as / manual / excluded, with the warning shown | P5, P9 |
| 5 | Trees, cars, people or poles in front | Wall outline has holes, so area comes out low; renders paint over the tree | Occluder label; not subtracted; drawn on top in renders | P4, P5, P7 |
| 6 | Neighbouring house or row house in the photo | Neighbour's walls are measured and costed | `multiple_buildings` warning; user marks their own building | P3, P4 |
| 7 | House cut off by the photo frame | Missing area | Warning; manual extension, or a manual side | P3, P5 |
| 8 | No door visible (blank side wall) | No scale reference | Method A or B with user lengths required | P5 |
| 9 | Non-standard doors or another country's sizes | Wrong scale | Defaults from settings (D1), always editable, uncertainty shown | P5 |
| 10 | Gable or triangular walls, sloped roof line | Rectangles overstate the area | Polygons, not boxes | P4, P5 |
| 11 | Round or square pillars, freestanding or engaged | Only the visible face counted | `shape` and `exposed_faces` attributes | P5 |
| 12 | Railings | Area-based pricing where suppliers price per metre | Polyline length × height; calculation method by material | P5, P6 |
| 13 | Compound wall painted on both sides | Half the area | `both_sides` attribute | P5 |
| 14 | Balcony soffit (underside) | Not visible in the photo | `soffit_depth_m` attribute | P5 |
| 15 | Cladding on part of a wall, paint on the rest | Same area counted twice | `custom_zone` with layering | P5, P6 |
| 16 | Windows or gate that are kept, not refinished | Painted over in the preview and counted as wall | Openings subtracted; not rendered unless assigned | P5, P7 |
| 17 | Multi-coat paint, primer, putty | Too little paint and missing items | Coats in the formula; accessories; prep rules | P6 |
| 18 | Peeling paint, or a new house with bare brick | Preparation or plaster missing from the cost | Surface condition → prep rules; bare-brick warning | P6 |
| 19 | Paint sold in fixed cans, tiles in boxes | Exact litres can't be bought | Pack optimisation; exact and purchase amounts both shown | P6 |
| 20 | Heavy cladding on a balcony or parapet | Structural risk with no warning | Weight threshold warning; recommend an engineer | P6, P11 |
| 21 | Material unsuitable for a part (glass railing on a wall) | Nonsense estimate | `applicable_labels` validation | P6 |
| 22 | Second and third storeys | Scaffolding not costed | `storeys` + scaffolding mode | P8 |
| 23 | Rates differ by city and go out of date | Wrong totals | Region rates, `updated_at` and source shown; project overrides | P6, P8 |
| 24 | Catalogue rates change after a report | Old report no longer matches the app | Immutable estimate snapshot | P8, P9 |
| 25 | User edits after estimating | Outdated numbers or images | Hash-based **Out of date** badges; reports refresh first | §5.7 |
| 26 | Two tabs or devices editing the same project | Silent overwrite | Optimistic locking, 409 + reload | §5.7, P12 |
| 27 | iPhone HEIC; rotated phone photos; 48 MP photos | Upload fails; outlines on a sideways image; slow uploads | HEIC conversion; EXIF orientation; browser resize | P3 |
| 28 | Slow mobile connection | Uploads time out | Browser compression to ~1 MB; retries; small thumbnails | P3 |
| 29 | Night, backlit, rain or deep shadow | Poor detection and preview | Exposure warnings and retake advice; LAB recolouring keeps shadows | P3, P7 |
| 30 | Duplicate photos of one side | Area counted twice | Perceptual hash warning; one plane per side | P3, P5 |
| 31 | GPS in photo metadata; faces of passers-by | Privacy leak in stored files and reports | Strip metadata; blur people | P3, P4 |
| 32 | Text in the photo trying to instruct the AI | A "safe" verdict for unsafe content | Fixed schemas, rules in code, provider moderation | §5.9, P3 |
| 33 | AI provider down, rate-limited or over budget | Feature stops; surprise bill | Manual drawing, deterministic preview, quotas, budget | P4, P7, P10 |
| 34 | AI image adds or removes windows or balconies | Picture contradicts the estimate | Start from the preview; structure check; label as illustration | P10 |
| 35 | Image provider refuses a normal house photo | Confusing failure | `AI_RENDER_REFUSED` message; fall back to the preview | P10 |
| 36 | Under-construction house (scaffolding, unfinished floors) | Odd detection; estimate for a surface that doesn't exist yet | Warning; manual sides; plaster not estimated | P3, P6 |
| 37 | User wants to discuss the result with a contractor | Contractor can't open the app | Self-contained PDF with formulas, rates and a notes page | P9 |
| 38 | Account deletion request | Photos kept forever | Delete job for all files; lifecycle rules | P12 |

---

## 9. Quality targets, risks and limitations

### 9.1 Risks

| Risk | Mitigation |
|---|---|
| Segmentation quality is too low | Measured in P0.5 before building; the editor and click-to-segment make correction fast |
| Measurement error is larger than expected | Calibrated in P0.4 on real houses; honest ranges; method A always available |
| AI realism changes the house | The deterministic preview is primary; structure check; clear labelling |
| AI cost spikes | Per-user quotas, global budget, result reuse by hash, alarms |
| Models or providers change | Adapters + ADRs; IDs only in configuration; `make smoke-ai` |
| Model licences restrict commercial use (D4) | Not a concern: the project is development/demo only (D4, answered 2026-12-18). The licence is still recorded in every ADR |
| Sample rates mistaken for real prices | "Sample values" label until D2 is settled; date and source shown |
| Non-technical users get lost in the editor | Wizard, good defaults, help tips, usability session (P12.5) |
| One EC2 instance is a single point of failure, and the database shares its disk | Nightly dumps to S3, daily EBS snapshots, EC2 auto-recover, tested restore and rebuild drills (P13.5, acceptance) |
| Database, api and worker compete for one machine's CPU and memory | Container limits; worker concurrency setting; memory and disk alarms; resize the instance when they fire |
| Disk fills up with Docker images, logs or database growth | Log rotation; deploy keeps only the current and previous images (`docker image prune`); disk alarm at 80% |

### 9.2 Response-time targets ("reasonable time")

| Action | Target (p95) |
|---|---|
| Upload + Stage 1 checks | < 5 s after the file arrives |
| Stage 2 check | < 15 s |
| Detection | < 30 s |
| Preview render | < 5 s |
| Estimate recompute | < 1 s |
| AI render | < 90 s |
| PDF | < 20 s |
| Other API calls | < 500 ms |

### 9.3 Known limitations (seed for `docs/limitations.md`)

- Areas come from photos and carry an uncertainty band; hidden surfaces count only if the user enters them.
- Curved surfaces are approximated by flat planes; roofs themselves aren't estimated.
- No structural analysis; weight warnings are advice only.
- Rates are samples until the owner supplies real ones; estimates are advisory, not quotations.
- AI images are illustrations; quantities come only from the measured regions.
- Plastering and other civil work aren't estimated.
- Preview lighting matches the original photo, not other times of day.

---

## 10. Later options (not planned)

- Short video upload with automatic selection of the sharpest frames (requirement 5.1's "extract clear usable views"; D5).
- Read-only share links for contractors; supplier price feeds (D6).
- Several photos per side merged for better accuracy; phone AR measurement.
- Multi-language UI.
- If uptime or load outgrows one instance: a second app instance behind a load balancer, with PostgreSQL moved to its own instance.

---

## 11. Conventions

- **Branches:** `main` (deployed), `develop` (integration), `feature/p<N>-<desc>`.
- **Commits:** `feat(p3): add HEIC conversion (P3.2)`; `fix(...)`, `docs(plan): …`, `chore(...)`.
- **API:** everything under `/api/v1`. Errors are always `{error_code, message, details}`. Job-backed actions return `202 {job_id}`.
- **Code:** Python `snake_case`, ruff-formatted; React components `PascalCase`, one per folder with its test.
- **Configuration:** only through environment variables listed in `.env.example`; secrets never in git.
- **Fixtures:** every photo has a licence line in `fixtures/README.md`.
- **UI colours (owner, 2026-12-18):** solid colours only — **no gradients** anywhere (backgrounds, buttons, cards, charts). Plain flat fills and borders.
- **UI typography (owner, 2026-12-18):** the font must be **even** — one sans-serif family throughout, with a consistent type scale and consistent weights; no decorative, mixed or inconsistent fonts.
- **Scope (owner, 2026-12-18):** this project stays in development/demo only and will not reach real users; non-commercial models and libraries are allowed (see D4).

---

## Appendix A: Error and warning codes

| Code | Type | User message (short) |
|---|---|---|
| `FILE_TOO_LARGE` | reject | The file is over 15 MB. Try again; the app compresses photos for you |
| `UNSUPPORTED_FORMAT` | reject | Use a JPEG, PNG, WebP or HEIC photo |
| `IMAGE_TOO_LARGE` | reject | The image is too large to process |
| `RESOLUTION_TOO_LOW` | reject | The photo is too small. Take it with the phone camera at full size |
| `IMAGE_BLURRY` | reject/warn | The photo is blurry. Hold the phone still or tap to focus |
| `TOO_DARK` / `OVEREXPOSED` | warn | Take the photo in daylight, with the sun behind you |
| `DUPLICATE_PHOTO` | warn | This looks like a photo you've already added |
| `CONTENT_NOT_ALLOWED` | reject | This photo can't be used |
| `NOT_EXTERIOR` | reject | Use a photo of the outside of the house |
| `NOT_A_PHOTO` | reject | Use a real photo, not a drawing or a screenshot |
| `OUT_OF_SCOPE_BUILDING` | reject | Only houses and small low-rise buildings are supported |
| `MULTIPLE_BUILDINGS` | warn | Mark your building in the next step |
| `HOUSE_CUT_OFF` | warn | Part of the house is outside the photo and won't be counted |
| `CHECK_PENDING` | info | The automatic check is delayed. You can carry on; AI images unlock once it passes |
| `DETECTION_UNAVAILABLE` | info | Automatic outlining is unavailable. Draw the parts by hand |
| `PLANE_TOO_OBLIQUE` | block | Enter the wall's width or two measured lengths |
| `MATERIAL_NOT_APPLICABLE` | reject | This material can't be used on this part |
| `VERSION_CONFLICT` | reject | This project changed in another window. Reload to continue |
| `AI_QUOTA_EXCEEDED` | reject | Today's limit for AI images is reached. The preview is still available |
| `AI_RENDER_STRUCTURE_CHANGED` | info | The AI image changed your house's shape, so the preview is shown instead |
| `AI_RENDER_REFUSED` / `AI_RENDER_UNAVAILABLE` | info | The AI image couldn't be made. The preview is still available |

## Appendix B: API index

| Method and path | Phase | Notes |
|---|---|---|
| `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`; `GET /users/me` | P2 | |
| `POST/GET /projects`; `GET/PATCH/DELETE /projects/{id}`; `POST /projects/{id}/duplicate` | P2 | |
| `GET /jobs/{id}`; `POST /jobs/{id}/cancel` | P1 | |
| `POST/GET /projects/{id}/images`; `GET/PATCH/DELETE /images/{id}` | P3 | upload returns 202 |
| `GET/PATCH /projects/{id}/sides` | P3, P5 | |
| `POST /images/{id}/detect` | P4 | 202 |
| `POST /images/{id}/segment-point` | P5 | |
| `GET/PUT /images/{id}/regions`; `GET/PUT /images/{id}/planes` | P5 | with version |
| `GET /projects/{id}/measurements` | P5 | |
| `GET /materials`; `POST/PATCH /materials` (admin) | P6 | |
| `POST/GET /projects/{id}/variants`; `PATCH/DELETE /variants/{id}` | P6 | |
| `GET/PUT /variants/{id}/assignments` | P6 | with version |
| `POST /variants/{id}/renders` (`kind=preview` P7, `kind=ai` P10); `GET /renders/{id}` | P7, P10 | 202 |
| `POST/GET /variants/{id}/estimate`; `GET /projects/{id}/estimates/compare` | P8 | |
| `GET/PUT /projects/{id}/rate-overrides` | P8 | |
| `POST /variants/{id}/report`; `GET /projects/{id}/reports`; `GET /reports/{id}/download` | P9 | 202 |

## Appendix C: Template for `docs/PROGRESS.md`

Copy everything inside the fence into `docs/PROGRESS.md` in P0.1.

````markdown
# HouseApp progress

Plan: docs/implementation-plan.md (v2). This file is the only record of what is done.
Status values: Not started · In progress · Blocked · Done · Deferred

## Status board

| Phase | Status | Owner / session | Started | Finished | Tasks done | Notes |
|---|---|---|---|---|---|---|
| P0 Spikes and decisions | Not started | | | | | |
| P1 Bootstrap, local stack, CI | Not started | | | | | |
| P2 Auth, projects, ownership | Not started | | | | | |
| P3 Upload and guardrails | Not started | | | | | |
| P4 Detection and outlines | Not started | | | | | |
| P5 Region editor and measurement | Not started | | | | | |
| P6 Catalogue, variants, quantities | Not started | | | | | |
| P7 Preview renderer | Not started | | | | | |
| P8 Cost estimate | Not started | | | | | |
| P9 Report | Not started | | | | | |
| M1 Prototype complete | Not started | | | | | |
| P10 AI redesign | Not started | | | | | |
| P11 Material guidance | Not started | | | | | |
| P12 Hardening | Not started | | | | | |
| P13 EC2 deployment, backups, monitoring | Not started | | | | | |
| P14 Documentation | Not started | | | | | |

## Owner decisions (plan §0.4)

| # | Decision | Date | Decided by |
|---|---|---|---|
| D1 | | | |
| D2 | | | |
| D3 | | | |
| D4 | | | |
| D5 | | | |
| D6 | | | |

## Decisions (ADRs)

| ADR | Topic | Status | Summary |
|---|---|---|---|

## Measured results

| What | Value | Date | Source |
|---|---|---|---|
| Wall IoU / window IoU (P4) | | | |
| Measurement error, method B (P0.4/P5) | | | |
| AI structure-check pass rate (P10) | | | |

## Deviations from the plan

| Date | Phase / task | Deviation | Reason | ADR |
|---|---|---|---|---|

## Open issues

| # | Issue | Found in | Severity | Target phase |
|---|---|---|---|---|

## Hand-off log (newest first)

### YYYY-MM-DD, <session or agent name>, Phase <N>
- Done: <task IDs>
- Half-done: <task IDs and their state>
- How to verify: <commands, tests, screens>
- Next step: <the exact next task>
- Watch out for: <anything surprising>
````

## Appendix D: ADR template

```markdown
# ADR-<nnn>: <topic>
Date: YYYY-MM-DD · Status: Proposed | Accepted | Replaced by ADR-<nnn>

## Context
<what has to be decided and why now>

## Options considered
| Option | Quality (measured) | Latency | Cost | Licence | Notes |
|---|---|---|---|---|---|

## Decision
<the choice, with exact model IDs, versions and configuration values>

## Consequences
<what this changes in the plan; follow-ups>
```

*End of plan.*