# Segmentation spike (P0.5)

**Status: Not started.** Needs labelled outlines (public datasets, see
`fixtures/README.md`) and access to the models. The dev machine is a MacBook
Air M3 with 16 GB: models run natively on macOS, not in Docker.

## Goal

Compare at least two options for outlining building parts (wall, window, door,
balcony, railing, pillar, parapet, gate, compound wall, roof edge):

1. SAM 3, self-hosted (MLX port or PyTorch MPS). Takes text prompts such as
   "window". The weights are gated under Meta's SAM License: request access
   first.
2. SAM 2.1 Tiny / Small, self-hosted (MLX or Core ML). Clicks and boxes only.
3. A hosted Grounded-SAM / SAM 2 through a provider API.
4. A no-model baseline: hand-drawn outlines with a flood-fill / GrabCut assist.
5. VLM-only polygons as a weak baseline (DeepSeek's vision guide documents no
   boxes or segmentation).

Measure, per label against the P0.3 hand labels:

- IoU
- latency per image
- cost per image
- licence (D4)
- point-prompt support (needed for P5.2 click-to-segment)

## Planned layout (fill in when unblocked)

```
spikes/segment/
  compare.py      # runs each option over fixtures/labels/, prints IoU table
  options/
    hosted_sam.py
    local_sam.py
    vlm_baseline.py
  README.md       # results table -> ADR-001
```

Environment variables (never commit values): `OPENROUTER_API_KEY`,
`FIREWORKS_API_KEY`.

The output table goes into `docs/decisions/ADR-001-segmentation.md` and
`docs/PROGRESS.md` → Measured results.
