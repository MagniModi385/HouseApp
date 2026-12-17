# HouseApp progress

Plan: docs/implementation-plan.md (v2). This file is the only record of what is done.
Status values: Not started · In progress · Blocked · Done · Deferred

## Status board

| Phase | Status | Owner / session | Started | Finished | Tasks done | Notes |
|---|---|---|---|---|---|---|
| P0 Spikes and decisions | In progress | commandcode-agent | 2026-12-18 | | P0.1, P0.4 (synthetic), P0.8 (ADR-004/005 accepted; others proposed) | P0.2/P0.3/P0.5–P0.7 need owner input (photos, API keys) |
| P1 Bootstrap, local stack, CI | Not started | | | | | |
| P2 Auth, projects, ownership | Not started | | | | | |
| P3 Upload and guardrails | Not started | | | | | |
| P4 Detection and outlines | Not started | | | | | |
| P5 Region editor and measurement | Not started | | | | | |
| P6 Catalogue, variants, quantities | Not started | | | | | |
| P7 Preview renderer | Not started | | | | | |
| P8 Cost estimate | Not started | | | | | |
| P9 Report | Not started | | | | | |
| M1 Prototype complete | Not started | | | | | |
| P10 AI redesign | Not started | | | | | |
| P11 Material guidance | Not started | | | | | |
| P12 Hardening | Not started | | | | | |
| P13 EC2 deployment, backups, monitoring | Not started | | | | | |
| P14 Documentation | Not started | | | | | |

## Owner decisions (plan §0.4)

| # | Decision | Date | Decided by |
|---|---|---|---|
| D1 | Target country/region — pending. Default in use: configurable, samples labelled "sample values" | | |
| D2 | Real material/labour rates — pending. Default in use: seeded sample values with `updated_at` per rate | | |
| D3 | Monthly AI spend limit — pending. Default in use: global `AI_DAILY_BUDGET`, AI stops at limit, deterministic paths keep working | | |
| D4 | Commercial use — pending. Default assumed: yes, only commercially licensed models | | |
| D5 | Video upload — pending. Default: photos only in M1 | | |
| D6 | Secondary user access — pending. Default: PDF only in M1 | | |

## Decisions (ADRs)

| ADR | Topic | Status | Summary |
|---|---|---|---|
| ADR-001 | Segmentation | Proposed | Blocked on P0.5 spike (API keys + P0.3 labels) |
| ADR-002 | Image edit | Proposed | Blocked on P0.6 spike; no free image-edit model exists |
| ADR-003 | Vision model + data terms | Proposed | Blocked on P0.7 spike; candidate `nvidia/nemotron-3.5-super-vl:free` |
| ADR-004 | Job queue | Accepted | Postgres `jobs` table, `FOR UPDATE SKIP LOCKED` |
| ADR-005 | PDF library | Accepted | WeasyPrint, system deps in the Dockerfile |
| ADR-006 | Measurement uncertainty + blur thresholds | Proposed | Starting values kept; synthetic run done, real-photo run pending |

## Measured results

| What | Value | Date | Source |
|---|---|---|---|
| Wall IoU / window IoU (P4) | | | |
| Measurement error, method B (P0.4/P5) | **synthetic:** 5/5 within ±15%, max 2.14% (A ~0%, B-default −14.09% on non-standard door, C max 24.23% within ±30% band). Real-photo run pending P0.2 | 2026-12-18 | `spikes/measure/synthetic_eval.py` |
| AI structure-check pass rate (P10) | | | |

## Deviations from the plan

| Date | Phase / task | Deviation | Reason | ADR |
|---|---|---|---|---|

## Open issues

| # | Issue | Found in | Severity | Target phase |
|---|---|---|---|---|
| 1 | Phase 0 spikes P0.5–P0.7 need OpenRouter/Fireworks API keys | P0 | High | P0 |
| 2 | Phase 0 fixtures P0.2–P0.3 need licensed exterior photos + real measurements | P0 | High | P0 |

## Hand-off log (newest first)

### 2026-12-18, commandcode-agent, Phase 0
- Done: P0.1 (`docs/PROGRESS.md`), P0.4 synthetic measurement spike
  (`spikes/measure/`), P0.8 ADRs (`docs/decisions/ADR-001..006`; 004/005
  Accepted, others Proposed), `fixtures/` and `spikes/` scaffolding.
- Half-done: P0.2/P0.3 fixtures (blocked: need licensed photos with licence
  notes, real measurements for 5 houses, 10 hand-labelled photos);
  P0.5/P0.6/P0.7 spikes (blocked: need provider API keys).
- How to verify: `cd spikes/measure && uv run python synthetic_eval.py`
  (expect "B-measured within +/-15%: 5/5 -> acceptance PASS").
- Next step: owner supplies photos + OpenRouter/Fireworks API key; re-run
  P0.4 on real ground truth; run P0.5–P0.7.
- Watch out for: no free image-edit model exists on OpenRouter/Fireworks
  (`recraft/recraft-v4.1-flash-v2` is generation-only). ADR-004 and ADR-005
  are resolved, so Phase 1 can start.
