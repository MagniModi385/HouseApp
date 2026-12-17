# Image-edit spike (P0.6)

**Status: Blocked — needs provider API keys and P0.2 fixtures.**

## Goal

Compare at least two providers/models in two modes:

- (a) **Refine**: take a Phase 7-style deterministic preview (+ original) and
  make it photo-realistic without changing geometry.
- (b) **Masked inpaint**: per material group, if the provider accepts masks.

Measure on 5 photos:

- structure preservation score (defined in P10.2 — edge F1 + SSIM + same size)
- latency
- cost per render
- refusals
- licence (D4)

Check current model IDs on each provider's site before running. Candidates as
of Dec 2026: FLUX.2 / FLUX.3 on OpenRouter, FLUX Kontext on Fireworks, BFL's
own API. (Free options: none on OpenRouter/Fireworks for image editing.)

Environment variables: `OPENROUTER_API_KEY`, `FIREWORKS_API_KEY`.

Output goes into `docs/decisions/ADR-002-image-edit.md` and `PROGRESS.md`.
