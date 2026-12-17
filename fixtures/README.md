# Fixtures

Test photos and ground-truth data for the Phase 0 spikes and later acceptance tests.

## Layout

- `photos/` — exterior photos of low-rise houses covering the §8 scenarios
  (frontal, angled, two-storey, trees/cars in front, row house, corner shot,
  dusk, under construction, portrait, HEIC).
- `labels/` — hand-labelled outlines for 10 photos (LabelMe or CVAT polygon JSON).

## Licence rule

Every photo needs a source and licence line here before it is committed
(plan §0.2 rule 6, §11 Conventions). Do not commit real people's houses without
a licence note.

## Status

**Blocked — owner input needed (P0.2, P0.3).** No licensed photos or real
measurements have been supplied yet. Until then the measurement spike uses
synthetic projections with known ground truth (`spikes/measure/synthetic_eval.py`).

## Photo table

| File | Scenario | Source / licence | Real measurements recorded | Ground truth |
|---|---|---|---|---|
| _none yet_ | | | | |
