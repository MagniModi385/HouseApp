# ADR-001: Component segmentation
Date: 2026-12-18 · Status: **Leaning (not final)**: SAM 2.1 Tiny as a click-to-outline assist on its own small EC2 (CPU); SAM 3 only if SAM 2.1 proves too weak. Needs more photos and per-label measurements before it is Accepted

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

## Decision (leaning)

**Where it runs (owner, 2026-12-18).** The app is development-only with one user. Two EC2 instances:
the app box (2 vCPU, 4 GB: Caddy, api, worker, Postgres) and a separate small **segmentation box**
that serves only the segmentation model as a private service. Reasons: SAM does not fit beside the
app in 4 GB, the SAM box can be stopped when unused, a SAM crash cannot take the app down, and it
can later be swapped for a GPU instance (SAM 3) without touching the app. While building, the Mac
runs the same service. If the service is off or slow the app says "Automatic outlining is
unavailable, draw the parts by hand" (`DETECTION_UNAVAILABLE`); hand drawing always works.
Guardrails for the service: no public address, only the app box may call it, a shared secret on
every request, a photo size limit, a time limit per request.

**Which model.** SAM 2.1 Tiny (`facebook/sam2.1-hiera-tiny`) is the first choice. Measured on 2 CPUs
and 4 GB (`PROGRESS.md`): about 3 to 4 s to read a photo, 0.07 s per click after that, 2.25 GB peak
memory. Quality on two real house photos, six clicks each (clicking once and taking the model's best mask):

| Click on | Result |
|---|---|
| Large window (laterite house), arch opening, small window, steps, roof | **Good**: clean outlines, iou score 0.75 to 0.93 |
| Barred window, door (white house) | **Partial**: only one pane or part of the door |
| Wall | Takes the whole front including the roof (white house) or the gables and the arch openings (brick house). Openings inside a wall are cut out later by the measurement, so that part is fine; the roof must be trimmed |
| Arch frame (thin decorative band), base of the wall | **Poor**: a sliver or a puddle, score 0.27 |

**Update (box prompts, real service):** a rough box around a part works much better than a click (scores 0.96 to 0.98 on windows and arch openings). The editor offers both ("Outline with help"). Automatic detection of every part needs something that can *name* parts: the vision model's boxes were unreliable, so it is Deferred to SAM 3 with text prompts on the GPU machine.

So it works as an **assist** (a first outline the user then fixes), not as automatic detection of
every part. Negative clicks (SAM supports them) and the editor's vertex tools cover the rest. Two photos
is not a benchmark; mask quality still needs the per-label IoU the plan asks for (P0.5).

## Consequences

- The provider adapter interface `segment(prompts | points)` in
  `app/ai/providers/base.py` stays provider-neutral, so a local HTTP service on
  the Mac and a hosted API are interchangeable.
- On the EC2 server the Mac-only builds (MLX, Core ML) don't run; P0.5 must also
  time the chosen model on Linux CPU.
- Per-label IoU is recorded in `PROGRESS.md` → Measured results.
