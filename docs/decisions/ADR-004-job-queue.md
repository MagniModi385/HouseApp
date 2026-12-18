# ADR-004: Job queue for long-running work
Date: 2026-12-18 · Status: Accepted

## Context

Several actions take seconds to minutes (guardrail check, detection, preview
render, estimate, PDF, AI render). They must survive API restarts, retry
transient provider errors, run a limited number concurrently, and keep the
prototype to a small number of containers on one EC2 instance.

Options considered:

| Option | Quality (measured) | Latency | Cost | Licence | Notes |
|---|---|---|---|---|---|
| Postgres `jobs` table with `SELECT … FOR UPDATE SKIP LOCKED` | not measured | start latency ≈ poll interval (1–2 s) | $0 extra | PostgreSQL licence | One fewer service; jobs live next to the data; enough for a prototype |
| Redis + arq | not measured | lower poll latency | extra container + memory | BSD / MIT | Needed only if job volume outgrows Postgres |
| Celery + Redis | not measured | similar | extra container + broker | BSD | More moving parts; heavier worker image |
| SQS + separate worker | not measured | low | per-request cost | AWS | Cloud dependency, harder local dev |

## Decision

Use a `jobs` table in PostgreSQL 16, polled by the worker (same Docker image,
`python -m app.worker`) with `FOR UPDATE SKIP LOCKED`. Skeleton in Phase 1
(P1.5): heartbeats every 10 s, a reaper that re-queues jobs whose heartbeat is
older than 2 minutes, at most 3 attempts with exponential backoff, and,
from Phase 3 (the first AI job), idempotent by `(type, input_hash)`. A job whose
worker died is re-queued by the reaper only while `attempts < max_attempts`;
otherwise it is marked `failed` (`WORKER_LOST`).

Revisit (Redis + arq) if the queue age or polling load becomes a measured
problem; record the measurement first.

## Consequences

- Phase 1 adds the `jobs` and `ai_calls` tables and a `noop` job type.
- Every job-backed API returns `202 {job_id}`; clients poll `GET /jobs/{id}`.
- The worker is started in every compose file (dev and prod) with the same
  image as the API.
