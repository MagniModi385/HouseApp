# Segmentation spike (P0.5)

**Status: Blocked — needs provider API keys (OpenRouter / Fireworks) and the
P0.3 labelled fixtures.**

## Goal

Compare at least two options for outlining building parts (wall, window, door,
balcony, railing, pillar, parapet, gate, compound wall, roof edge):

1. Hosted Grounded-SAM / SAM 2 through a provider API.
2. SAM 2 self-hosted on CPU in the worker.
3. VLM-only polygon baseline (e.g. `nvidia/nemotron-3.5-super-vl:free`).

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
