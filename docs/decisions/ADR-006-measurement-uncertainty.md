# ADR-006: Measurement uncertainty and blur thresholds
Date: 2026-12-18 · Status: Proposed (thresholds pending real-photo calibration)

## Context

Plan §5.4 uses starting per-axis uncertainties for calibration methods A–C and
starting blur thresholds for the Stage 1 quality gate. They must be checked on
houses with known dimensions (P0.2/P0.4) before Phase 5 relies on them.

## Options considered

No alternatives are measured yet. The starting values are:

| Method | Per-axis uncertainty (start) |
|---|---|
| A — user types plane W × H | ±3% |
| B-measured — one horizontal + one vertical measured length | ±5% |
| B-default — standard door width/height defaults | ±10% |
| C — one reference, uniform scale | ±15%; blocked when oblique (opposite-edge ratio < 0.7) |

Blur: Laplacian variance on a 1024 px greyscale copy; start reject < 60,
warn < 120.

## Decision (proposed)

Keep the §5.4 starting uncertainties and blur thresholds for now. Synthetic
run (`spikes/measure/synthetic_eval.py`, 2026-12-18) shows the geometry returns
the true area exactly when calibration is accurate, and that realistic ±2%
reference noise gives B-measured errors of ≤ 2.14% across 5 walls. Method C's
errors reached 24% (within its ±30% area band), confirming that C must stay
blocked on oblique planes.

**Pending:** re-run on the real ground-truth houses from P0.2 and update the
table before closing P0.4.

## Consequences

- Phase 5 uses these bands in the UI and in the estimate's low–high range.
- Recalibration changes numbers without code changes (values live in one
  config module) and is logged here and in `docs/PROGRESS.md`.
