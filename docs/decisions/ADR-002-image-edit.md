# ADR-002: Photo-realistic image edit
Date: 2026-12-18 · Status: Proposed (blocked on P0.6 spike)

## Context

Phase 10 adds an optional photo-realistic render that starts from the
deterministic Phase 7 preview and must preserve the house's structure. The
model must accept an image input (img2img / masked inpaint), which rules out
text-to-image-only models.

Candidates to measure in `spikes/edit/` (check current model IDs on each
provider's site before running):

| Candidate | Mode | Cost | Licence | Notes |
|---|---|---|---|---|
| FLUX.2 / FLUX.3 on OpenRouter | refine / inpaint | paid | check | plan candidate |
| FLUX Kontext on Fireworks | refine / inpaint | paid (trial credit) | check | plan candidate |
| BFL API | refine / inpaint | paid | check | first-party |
| `recraft/recraft-v4.1-flash-v2` | generation only | ~$0.007/image | check | **no image input** — not usable for this task |
| deterministic Phase 7 preview | fallback | $0 | in-house | always available; the free path |

**Free models:** no free image-generation or image-edit model is currently
available on OpenRouter or Fireworks. The deterministic preview remains the
free/default path; AI rendering is opt-in and budgeted (D3).

## Options considered

Quality is the P10.2 structure-preservation score (edge F1 + SSIM + same size).
Not measured until P0.6 runs on fixtures and API keys exist.

## Decision (proposed)

Not decided. Blocked on API keys and P0.2 fixtures.

## Consequences

- Provider adapter interface `edit_image(image, mask?, init_image?, prompt)`.
- Every output goes through `structure_check.py`; failures fall back to the
  preview with `AI_RENDER_STRUCTURE_CHANGED`.
