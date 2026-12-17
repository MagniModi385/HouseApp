# ADR-003: Vision check model and data terms
Date: 2026-12-18 · Status: Proposed (blocked on P0.7 spike)

## Context

Stage 2 of the guardrails (§6) makes one vision call per image and must return
a fixed JSON schema reliably, including refusals for unsafe content and a
building-type classification. The provider's data terms matter: user photos
must not be used to train their models.

Candidates to measure in `spikes/vision/`:

| Candidate | Cost | Rate limit | Licence | Data terms |
|---|---|---|---|---|
| `nvidia/nemotron-3.5-super-vl:free` (OpenRouter) | $0 | 20 req/min, 50 req/day (1,000/day after $10 credits) | check (open weights?) | **must check** |
| `nvidia/nemotron-3-nano-omni:free` (OpenRouter) | $0 | same free tier | check | must check |
| Fireworks Llama vision model | paid (trial credit) | provider limit | check | **must check** |

Text inside photos can try to instruct the model (prompt injection). Model
output is only ever parsed into a fixed schema; decisions are made by rules in
code (§5.9).

## Decision (proposed)

Not decided. Blocked on API keys and P0.2 fixtures.

Defaults if unanswered: assume commercial use is planned (D4), so only models
with commercially suitable licences; keep D3's global AI daily budget in front
of every provider call.

## Consequences

- `app/ai/providers/base.py` exposes `check_image()`.
- The chosen model and its data terms are recorded here and linked from
  `docs/limitations.md`.
