# Measurement spike (P0.4)

Implements the geometry in plan §5.4: straighten a wall plane from 4 image
corners, calibrate with methods A / B-measured / B-default / C, and compute
net areas, lengths and uncertainty bands.

## Run

```bash
cd spikes/measure
uv run python synthetic_eval.py
```

Single spec file:

```bash
uv run python cli.py spec.json
```

`uv` creates a local `.venv` and installs `numpy`, `opencv-python-headless`,
`shapely`.

## What the synthetic evaluation does

`fixtures/photos/` has no licensed real photos yet (P0.2 blocked), so
`synthetic_eval.py` builds 5 walls with known real dimensions (W × H), a door
and a window, and projects them through a random perspective homography. It
then runs all four calibration methods and compares the net wall area with
the true value. Reference lengths include ±2% simulated tape-measure noise.

## Result (2026-12-18, synthetic)

| Method | Max error | Within band? |
|---|---|---|
| A | ~0% | yes (±6% band) |
| B-measured | 2.14% | yes (±10% band) — 5/5 within ±15% |
| B-default | -14.09% (case 3, non-standard door) | yes (±20% band) |
| C | 24.23% (case 2) | yes (±30% band), but C stays blocked on oblique planes |

Acceptance condition "B-measured within ±15% on at least 4 of 5 houses" passes
on synthetic data. **The real-photo run (P0.2 ground truth) is still required**
before closing P0.4.

## Things to watch

- Method C's error depends on how well the averaged image-edge aspect matches
  the true aspect; that is why the plan blocks C on oblique planes and gives it
  a wider band.
- The straightening rectangle uses mean opposite-edge lengths (§5.4 step 1).
  Area is invariant to that choice when x and y are calibrated separately
  (methods A and B); it matters for method C.
