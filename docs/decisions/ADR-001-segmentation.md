# ADR-001: Component segmentation
Date: 2026-12-18 · Status: Proposed (blocked on P0.5 spike; labelled images now come from public datasets, see `fixtures/README.md`)

## Context

The system must outline building parts (wall, window, door, balcony, railing,
pillar, parapet, gate, compound wall, roof edge) from a single exterior photo,
and later support click-to-segment (P5.2). Phase 4 depends on this choice.
The area maths never uses model output directly: the user corrects the
outlines first.

Options to measure in `spikes/segment/` (development machine: MacBook Air M3,
16 GB; models there run natively, not in Docker, which has no Apple GPU):

| Option | Quality (IoU) | Latency | Cost per image | Licence | Point prompts | Text prompts |
|---|---|---|---|---|---|---|
| SAM 3, self-hosted (MLX port or PyTorch MPS) | pending P0.5 | pending (community numbers: ~0.8 s on M4 Pro, ~6.5 s on M2 via MPS patch) | $0 | Meta SAM License, gated weights (request access first) | yes | yes ("window", "wall") |
| SAM 2.1 Tiny / Small, self-hosted (MLX or Core ML) | pending P0.5 | pending (tiny is under 100 MiB) | $0 | Apache-2.0 (check weights) | yes | no |
| Hosted Grounded-SAM / SAM 2 | pending P0.5 | pending | pending | pending | likely | likely |
| No model: hand-drawn outlines with a flood-fill / GrabCut assist | n/a | instant | $0 | in-house | n/a | n/a |
| VLM-only polygons | weak baseline | pending | pending | pending | no | yes (DeepSeek's vision guide documents no boxes or segmentation) |

## Decision (proposed)

Not decided. Blocked on the P0.5 spike and the P0.3 labels. Whichever option
wins must support point prompts if P5.2 is to stay in scope. Licence is
recorded; non-commercial is acceptable (D4: development and demo only).

If no model is good enough, Phase 4 becomes "assisted outlining" and the
manual path (which Phase 5 already supports) carries the product.

## Consequences

- The provider adapter interface `segment(prompts | points)` in
  `app/ai/providers/base.py` stays provider-neutral, so a local HTTP service on
  the Mac and a hosted API are interchangeable.
- On the EC2 server the Mac-only builds (MLX, Core ML) don't run; P0.5 must also
  time the chosen model on Linux CPU.
- Per-label IoU is recorded in `PROGRESS.md` → Measured results.
