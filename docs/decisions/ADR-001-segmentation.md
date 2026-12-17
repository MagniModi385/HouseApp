# ADR-001: Component segmentation
Date: 2026-12-18 · Status: Proposed (blocked on P0.5 spike + P0.3 labels)

## Context

The system must outline building parts (wall, window, door, balcony, railing,
pillar, parapet, gate, compound wall, roof edge) from a single exterior photo,
and later support click-to-segment (P5.2). Phase 4 depends on this choice.

Options to measure in `spikes/segment/`:

| Option | Quality (IoU) | Latency | Cost per image | Licence | Point prompts |
|---|---|---|---|---|---|
| Hosted Grounded-SAM / SAM 2 | pending P0.5 | pending | pending | pending (check D4) | likely yes |
| SAM 2 self-hosted on CPU in worker | pending P0.5 | pending | $0 (instance CPU) | Apache-2.0 (check weights licence) | yes |
| VLM-only polygons (`nvidia/nemotron-3.5-super-vl:free`) | pending P0.5 | pending | $0 on free tier | check provider data terms | no |

## Decision (proposed)

Not decided. Blocked on:
1. Provider API keys (OpenRouter/Fireworks) for the hosted and VLM options.
2. P0.3 hand-labelled outlines for the 10 fixtures.

Whichever option wins must support point prompts if P5.2 is to stay in scope,
and its licence must allow commercial use (D4).

## Consequences

- The provider adapter interface `segment(prompts | points)` in
  `app/ai/providers/base.py` stays provider-neutral.
- Labels and confidence from P0.5 results are recorded in `PROGRESS.md`.
