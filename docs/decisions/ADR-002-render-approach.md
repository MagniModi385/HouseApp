# ADR-002: Render approach (code render)
Date: 2026-12-18 · Status: Proposed (blocked on the P0.6 render spike)

Replaces the earlier "Photo-realistic image edit" ADR: on 2026-12-18 the owner
decided that the redesigned view is made by code, not by an AI image model
(Phase 10 is dropped).

## Context

Requirement 5.4 wants the user's own house shown with the chosen materials,
preserving the building structure. A code render does that by construction:
it only changes pixels inside the user-corrected regions, so it can't invent or
remove windows, and it always matches the measured areas and quantities.

The open question is how good it looks and where it runs.

## Options considered

| Option | Look | Where it runs | Cost | Licence | Notes |
|---|---|---|---|---|---|
| **Level 1**: masks + real-size texture through the wall's perspective + the photo's shadows kept | flat but honest; good for paint and flat finishes | server (Python, OpenCV, NumPy) | $0 | in-house | planned for M1 |
| **Level 2**: Level 1 + relief from a normal map lit by a guessed light, joint lines, edge shading, glass/metal railings | convincing for stone, tile, panels | server | $0 | in-house | in M1 only if the spike shows it helps |
| Three.js live preview in the browser | instant material switching | browser | $0 | MIT | optional later (P7.10); the report must still use the server render so screen and PDF can't disagree |
| Blender headless (full 3D) | best | server | $0 | GPL | heavy; not considered for the prototype |
| AI image edit (FLUX Kontext etc.) | photo-realistic but can change the house | provider API / GPU | paid / GPU | non-commercial (FLUX dev) | **dropped** |

## Decision (proposed)

Server-side Python/OpenCV renderer. Level 1 in M1; Level 2 if P0.6 shows a
clear gain. Three.js stays an optional later add-on. Not final until the owner
has looked at the P0.6 before/after images.

## Consequences

- No image-edit provider and no `edit_image()` in the provider layer.
- Error codes `AI_RENDER_*` are removed; `renders` has a single kind.
- P0.6 outputs set the thresholds for the "no halo" and "lighting kept" tests
  in Phase 7.
- Datasets used for the spike are listed in `fixtures/README.md` with licences.
