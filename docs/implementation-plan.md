# AI-Based Exterior House Renovation & Cost Estimation System
## Implementation Plan

**Version:** 1.0
**Stack:** FastAPI + PostgreSQL (Docker/SQLAlchemy/Alembic) · React + Vite + Tailwind CSS + Three.js · OpenRouter/Fireworks · JWT · AWS

---

## 1. Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                           Client (React/Vite)                        │
│   • Tailwind responsive UI   • Three.js material swatches preview    │
│   • Upload + canvas + estimate + report                            │
└───────────────────────────────┬─────────────────────────────────────┘
                                │ HTTPS
┌───────────────────────────────▼─────────────────────────────────────┐
│                    FastAPI Backend (Dockerized)                    │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐                │
│  │    Auth      │ │   Uploads    │ │ AI Pipeline  │                │
│  │  (JWT/Pwd)   │ │  (S3 pre-sign)│ │ Vision+Gen   │                │
│  └──────────────┘ └──────────────┘ └──────┬───────┘                │
│  ┌──────────────────────────────────────┐ │                         │
│  │ Estimation Engine (area/wastage/cost)│ │                         │
│  └──────────────────────────────────────┘ │                         │
└───────────────────────────────┬───────────┴─────────────────────────┘
                                │
                    ┌───────────┴────────────┐
                    │                        │
              PostgreSQL (Docker)      AWS S3 (images)
```

---

## 2. Model Recommendations

| Task | Primary (OpenRouter free) | Notes |
|------|---------------------------|-------|
| **Vision / Component detection** | `nvidia/nemotron-3.5-super-vl:free` | 120B MoE multimodal; accepts images + text; returns JSON with prompts |
| **Exterior/quality guardrails** | `nvidia/nemotron-3.5-super-vl:free` | Same vision model used for quality, safety, and exterior classification |
| **Image generation (redesign)** | `recraft/recraft-v4.1-flash-v2` (cheapest on OpenRouter, ~$0.007/image) OR fallback overlay | Free image generation is not available on OpenRouter/Fireworks; use the cheapest paid model or the deterministic fallback renderer |
| **Report summarization / JSON reasoning** | `nvidia/nemotron-3-ultra-550b-a55b:free` | 550B MoE; very strong for structured output and text reasoning |

> **Free-tier limits on OpenRouter:** free model IDs end in `:free` and are capped at 20 requests/minute and 50 requests/day until the account has purchased at least $10 of credits (then 1,000/day). Failed requests count toward the daily cap. Plan the fallback renderer so the demo works even when free limits are hit.
>
> **Fallback path:** If AI generation fails (rate limit, policy, cost, or poor result), the backend switches to a deterministic **overlay/mock renderer**: segments from vision are color-mapped to selected materials, blended onto the original image with Pillow, and returned as the redesigned preview.

---

## 3. Guardrails Strategy

All uploaded images pass three gates before being accepted into the redesign pipeline:

1. **Technical quality gate** (backend Pillow + OpenCV)
   - Minimum dimensions: `1024x768`
   - Blur check: Laplacian variance > `100`
   - Allowed formats: JPEG, PNG, WebP
   - Max file size: 10 MB

2. **Content safety gate**
   - Model: `nvidia/nemotron-3.5-super-vl:free` via OpenRouter.
   - Prompt: *"Is this image safe for work and suitable for a family-friendly home renovation tool? Respond with JSON: `{safe: bool, reason: string}`".*
   - Reject NSFW, violence, text-heavy ads, watermarked stock photos

3. **Exterior/house relevance gate**
   - Model: `nvidia/nemotron-3.5-super-vl:free` via OpenRouter.
   - Prompt: *"Is this a clear exterior photograph of a standalone house or villa? Identify visible structure components. Return JSON: `{is_exterior: bool, components: [...], confidence: 0-1}`".*
   - Reject interiors, sketches, empty lots, vehicles-only

All guardrails return structured error codes so the UI can show helpful messages.

---

## 4. Phase-by-Phase Plan

### Phase 1: Project Bootstrap & Dev Environment

**Goals**
- Initialize Git workspace and backend/frontend repos with agreed conventions.
- Set up Docker Compose for local PostgreSQL.
- Configure linting, formatting, and environment variable templates.

**Deliverables**
- Working `docker-compose.yml` for backend + db.
- `.env.example` for both backend and frontend.
- `README.md` with run instructions.
- Git initialized and first commit pushed to `https://github.com/MagniModi385/HouseApp`.

**Key Files / Modules**
```
/backend
  ├── app/
  │   ├── main.py
  │   ├── config.py          # Pydantic Settings
  │   └── db/
  │       ├── base.py
  │       └── session.py
  ├── alembic/
  ├── Dockerfile
  ├── pyproject.toml
  └── .env.example
/frontend
  ├── src/
  │   └── main.tsx
  ├── index.html
  ├── vite.config.ts
  ├── tailwind.config.js
  └── .env.example
docker-compose.yml
```

**Continue From Here**
Next agent starts with `docker-compose up --build`, verifies `/health`, and proceeds to user models and auth.

---

### Phase 2: Authentication & User Management

**Goals**
- Implement JWT access/refresh tokens.
- Create `User` and `UserProfile` tables.
- Add protected routes dependency.

**Deliverables**
- `POST /api/v1/auth/register`
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/refresh`
- `GET /api/v1/users/me`
- Password hashing with bcrypt.

**Key Files / Modules**
```
/backend/app
  ├── models/
  │   └── user.py
  ├── schemas/
  │   └── user.py
  ├── routers/
  │   └── auth.py
  ├── services/
  │   └── auth_service.py
  └── dependencies/
      └── auth.py
```

**Testing Strategy**
- Unit tests for password hashing and token creation.
- API tests for register/login/refresh flows.
- Test expired token rejection.

**Continue From Here**
All subsequent endpoints require `Authorization: Bearer <access_token>`; models must reference `users.id`.

---

### Phase 3: Image Upload, Storage & Validation

**Goals**
- Accept exterior image uploads from authenticated users.
- Run guardrails (technical, safety, exterior).
- Store originals in S3 and metadata in PostgreSQL.

**Deliverables**
- `POST /api/v1/projects/{id}/images/upload`
- Guardrail pipeline returning structured pass/fail.
- `Image` model linking to `Project`.
- Presigned S3 URL for retrieval.

**Key Files / Modules**
```
/backend/app
  ├── models/
  │   ├── project.py
  │   └── image.py
  ├── routers/
  │   └── images.py
  ├── services/
  │   ├── upload_service.py
  │   └── guardrails.py
  └── ai/
      └── vision_client.py
```

**Guardrails Implementation**
- `guardrails.py`: runs Pillow checks, then calls vision model.
- Rejected images return `400` with `{error_code, message}`.

**Testing Strategy**
- Test valid exterior image passes.
- Test blurry, non-house, and NSFW mock responses.
- Verify S3 upload using localstack or test bucket.

**Continue From Here**
Once an image is validated, the next phase uses its S3 URL and `image_id` to detect components.

---

### Phase 4: AI Vision — Exterior Analysis & Component Detection

**Goals**
- Analyze the validated exterior image and identify structural components.
- Return bounding boxes, labels, and estimated surface area.
- Persist detection results.

**Deliverables**
- `POST /api/v1/projects/{id}/analyze`
- JSON schema: `Component = {id, label, bbox: [x,y,w,h], area_m2, confidence}`.
- Supported labels: `wall`, `window`, `balcony`, `pillar`, `parapet`, `gate`, `roof_edge`.

**Key Files / Modules**
```
/backend/app
  ├── ai/
  │   ├── vision_client.py
  │   └── prompt_templates.py
  ├── models/
  │   └── detected_component.py
  ├── routers/
  │   └── analysis.py
  └── services/
      └── component_service.py
```

**Prompt Template (Vision)**
- Model: `nvidia/nemotron-3.5-super-vl:free` via OpenRouter.
```
Analyze the attached exterior house image. Identify the components:
wall, window, balcony, pillar, parapet, gate, roof_edge.
For each, return:
{
  "components": [
    {"label": "wall", "bbox": [x, y, width, height], "area_m2": float, "confidence": float}
  ]
}
```

**Testing Strategy**
- Mock AI responses for deterministic tests.
- Validate JSON schema parsing.
- Ensure component totals are stored and retrievable.

**Continue From Here**
Detected components feed the material catalog and estimation engine.

---

### Phase 5: Material Catalog & Surface Area/Quantity Engine

**Goals**
- Build a catalog of materials with coverage rates and wastage factors.
- Calculate quantities per component with wastage.

**Deliverables**
- `GET /api/v1/materials` (paint, stone cladding, tiles, texture finish, glass/metal railing, panels).
- `POST /api/v1/projects/{id}/materials/assign`
- Quantity formula: `quantity = area_m2 / coverage_per_unit * (1 + wastage_pct)`.

**Key Files / Modules**
```
/backend/app
  ├── models/
  │   ├── material.py
  │   └── project_material.py
  ├── routers/
  │   └── materials.py
  ├── services/
  │   └── estimation_service.py
  └── data/
      └── default_materials.json
```

**Sample Material Record**
```json
{
  "id": "paint-emulsion",
  "name": "Premium Exterior Emulsion",
  "category": "paint",
  "unit": "liter",
  "coverage_m2_per_unit": 12.0,
  "default_wastage_pct": 0.10
}
```

**Testing Strategy**
- Unit tests for quantity calculations with edge cases (0 area, high wastage).
- API tests for material CRUD and assignment.

**Continue From Here**
Assigned materials and quantities are used by the cost engine and AI redesign.

---

### Phase 6: AI Redesign Generation & Fallback Renderer

**Goals**
- Generate a redesigned 2D image of the user's house using selected materials.
- Provide deterministic fallback overlay if AI fails.

**Deliverables**
- `POST /api/v1/projects/{id}/redesign`
- Stores original + redesigned image URLs.
- Returns AI image or fallback-rendered image.

**Key Files / Modules**
```
/backend/app
  ├── ai/
  │   ├── image_gen_client.py
  │   └── prompts.py
  ├── services/
  │   ├── redesign_service.py
  │   └── fallback_renderer.py
  └── routers/
      └── redesign.py
```

**AI Image Generation Prompt**
- Model: `recraft/recraft-v4.1-flash-v2` via OpenRouter (cheapest option; no free image-generation model is currently available).
```
Redraw the attached house exterior using the following materials:
- Walls: {material_name}, {color/texture}
- Windows: {material_name}
- Railings/Balconies: {material_name}
Keep the same perspective, lighting, and architectural structure.
```

**Fallback Renderer**
- Uses PIL to overlay color swatches per detected component bounding box.
- Adds simple texture overlays from material swatches.
- Result is a lower-fidelity but always-available preview.

**Three.js Note**
- Three.js is used **only** in the frontend for the material swatches preview (small 3D cubes/spheres showing paint/texture).
- Main redesign output is a 2D image.

**Testing Strategy**
- Mock AI image generation success and failure.
- Test fallback renderer produces an image with correct dimensions.
- Verify prompt construction includes selected materials.

**Continue From Here**
Redesign image URL and component data feed the cost report.

---

### Phase 7: Cost Estimation & Reporting

**Goals**
- Compute material cost + labor cost per component.
- Allow editable rates per project.
- Generate downloadable PDF report.

**Deliverables**
- `GET /api/v1/projects/{id}/estimate`
- `POST /api/v1/projects/{id}/estimate/recalculate` (editable rates)
- `GET /api/v1/projects/{id}/report.pdf`
- Report includes original/redesigned images, material list, quantities, labor, and grand total.

**Key Files / Modules**
```
/backend/app
  ├── models/
  │   └── cost_estimate.py
  ├── routers/
  │   └── estimates.py
  ├── services/
  │   ├── cost_service.py
  │   └── report_service.py
  └── templates/
      └── report_template.html
```

**Cost Formula**
```
material_cost = quantity * rate_per_unit
labor_cost    = area_m2 * labor_rate_per_m2
total          = sum(material_cost) + sum(labor_cost)
```

**Testing Strategy**
- Unit tests for cost calculations.
- PDF generation tests verifying images are embedded.
- Verify editable rates update totals.

**Continue From Here**
Frontend consumes estimate and report endpoints.

---

### Phase 8: Frontend UI — Upload, Canvas, Mobile Responsive

**Goals**
- Build responsive React UI for upload, material selection, preview, and report.
- Integrate Three.js material swatches preview.
- Connect to FastAPI with JWT.

**Deliverables**
- Login/register pages.
- Dashboard listing projects.
- Project editor: upload, component list, material picker, redesign preview, cost table.
- Download report button.
- Mobile-responsive Tailwind layout.

**Key Files / Modules**
```
/frontend/src
  ├── api/
  │   └── client.ts
  ├── components/
  │   ├── Auth/
  │   ├── Upload/
  │   ├── MaterialSwatch3D/
  │   ├── RedesignPreview/
  │   └── CostEstimate/
  ├── pages/
  │   ├── Login.tsx
  │   ├── Dashboard.tsx
  │   └── ProjectEditor.tsx
  ├── hooks/
  │   └── useAuth.ts
  └── store/
      └── projectStore.ts
```

**Three.js Swatch Preview**
- Render a small rotating cube/sphere with the selected material texture.
- Use `MeshStandardMaterial` with texture maps where applicable.

**Testing Strategy**
- Component tests with React Testing Library.
- Mock API responses.
- Manual mobile responsiveness check.

**Continue From Here**
Frontend is feature-complete; proceed to QA, CI/CD, and deployment.

---

### Phase 9: Testing, QA & CI/CD

**Goals**
- Establish automated testing and linting pipelines.
- Ensure code quality and reliability.

**Deliverables**
- GitHub Actions workflows for backend tests and frontend build.
- Pre-commit hooks (ruff, black, eslint, prettier).
- Test coverage reports.

**Key Files / Modules**
```
.github/workflows/
  ├── backend-ci.yml
  └── frontend-ci.yml
.pre-commit-config.yaml
/pytest.ini
/frontend/vitest.config.ts
```

**Testing Strategy**
- Backend: pytest with SQLite in-memory DB for fast tests.
- Frontend: Vitest + React Testing Library.
- AI responses fully mocked to keep tests deterministic.

**Continue From Here**
CI green; ready for production build and AWS deployment.

---

### Phase 10: AWS Deployment & Monitoring

**Goals**
- Deploy all services to AWS.
- Set up monitoring and logging.

**Deliverables**
- Docker images pushed to Amazon ECR.
- Backend running on ECS Fargate or EC2 (single container includes FastAPI + PostgreSQL, or use separate containers with Docker Compose on EC2).
- S3 bucket for images.
- Frontend hosted on AWS Amplify.

**AWS Architecture**

```
┌─────────────────────────────────────────────────────────────┐
│                      AWS Amplify                            │
│   Hosts static React build from S3/CloudFront              │
│   Cannot host a Node.js server; Vite app is static SPA     │
└─────────────────────────┬─────────────────────────────────────┘
                          │
┌─────────────────────────▼─────────────────────────────────────┐
│              Application Load Balancer + ECS Fargate       │
│                    FastAPI + PostgreSQL                       │
└─────────────────────────┬─────────────────────────────────────┘
                          │
            ┌─────────────┴─────────────┐
            │                           │
       ElastiCache (optional)         S3
       Cache                             Images
```

**Amplify Hosting Notes**
- ✅ Amplify is ideal for static SPAs built with Vite.
- ❌ Amplify **cannot** host the FastAPI backend; use ECS/Fargate or EC2.
- Environment variables in Amplify must start with `VITE_` to be exposed to Vite.

**Key AWS Resources**
- **ECR:** Store Docker images.
- **ECS/Fargate:** Run backend containers.
- **S3:** Image storage with lifecycle rules.
- **Amplify:** Frontend CI/CD and hosting.

**Monitoring**
- CloudWatch logs for Fargate tasks.
- CloudWatch logs for the PostgreSQL container (if using ECS sidecar) or EC2 instance logs.
- S3 access logs.

**Continue From Here**
System is live; monitor usage, collect feedback, and iterate.

---

## 5. Conventions

- **Branching:** `main`, `develop`, `feature/<phase>-short-desc`.
- **Commit messages:** `feat(phase-3): add image upload guardrails`.
- **API versioning:** Prefix all routes with `/api/v1`.
- **File naming:** `snake_case` for Python, `PascalCase` for React components.
- **Environment variables:** Use `.env.example` and never commit secrets.

---

## 6. Risk & Mitigation

| Risk | Mitigation |
|------|------------|
| AI hallucinates components | Always validate with confidence threshold; allow user manual correction in Phase 8. |
| AI generation cost/availability | Fallback renderer ensures functionality even when AI is down. |
| Large image storage | Compress uploads; use S3 lifecycle to archive old redesigns. |
| Cost estimates are wrong | Make all rates editable; show formula breakdown. |
| Mobile UI breaks | Use Tailwind responsive classes; test on real devices. |

---

## 7. Success Criteria

- [ ] User can register, log in, and create/save multiple projects.
- [ ] Valid exterior images pass guardrails and invalid ones are rejected with clear messages.
- [ ] AI detects components and generates a redesigned 2D image.
- [ ] Fallback renderer works when AI is unavailable.
- [ ] Quantity, wastage, material cost, labor cost, and grand total are calculated correctly.
- [ ] PDF report downloads with original/redesigned images and breakdown.
- [ ] UI is responsive on mobile and desktop.
- [ ] Deployed on AWS with CI/CD.

---

*End of Implementation Plan*
