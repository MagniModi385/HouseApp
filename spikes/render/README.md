# Render spike (P0.6)

**Status: first run done on 3 CMP facade images (2026-12-18); waiting for the owner's review of the before/after images, then ADR-002.**

Replaces the earlier image-edit spike: the redesigned view is made by code
(owner decision 2026-12-18, plan Phase 7, ADR-002).

## Goal

On 3 fixtures with rough hand-drawn (or dataset) outlines, build:

- **Level 1**: masks, real-size texture through the wall's perspective, the
  photo's own shadows kept.
- **Level 2**: relief from a normal map lit by a guessed light, joint lines,
  edge shading, railings.

Save before/after images, time per render, and a list of visible faults (halo
at edges, wrong light, flat look). The owner reviews the images; ADR-002
records the outcome.

## Data

Labelled facade images come from the CMP Facade Database (rectified facades,
CC BY-SA); see `fixtures/README.md`. These are flat, rectified walls, so they
test masks, texture and lighting but not perspective. Perspective is covered by
the synthetic homography in `spikes/measure/`.

## Run

```bash
cd spikes/render
uv run python run_cmp.py <cmp eval.parquet> <output dir> [image index ...]
```

The parquet is the Hugging Face mirror of CMP (`Xpitfire/cmp_facade`, `data/eval-*.parquet`,
114 images). Without indices it picks the 3 images with the most facade and window area.
Outputs (grids of original / L1 / L2 for paint, tile and brick, plus `report.json`) are
written outside the repo because they are derivatives of CC BY-SA images.

## First results (2026-12-18, 3 images of about 0.8 MP, run on the Windows PC)

| Measure | Result |
|---|---|
| Time per render | 0.03–0.2 s (plan target: under 5 s at 2048 px, about 7x the pixels) |
| Pixels outside the painted region | 100% identical to the original, every run |
| Broad-light correlation, original vs render | 0.96–0.99 (plan test: above 0.8) |
| Textures | procedural paint, tile 600x300 mm and brick 230x75 mm; no downloaded assets |

## Visible faults (what the owner should look at)

1. **Things in front of the wall are repainted.** The facade label includes a tree
   (image 91) and CMP has no occluder class, so the tree turns into a huge dark
   silhouette of "shadow". This confirms the plan's occluder region (§5.3, P7.6): trees,
   cars and poles must be marked and drawn back from the original pixels.
2. **Patchy light.** The edge-preserving blur keeps shadow edges crisper than a plain
   Gaussian, but mixed or soft shading still turns into blotches (image 43 balconies).
   Needs a better broad-light estimate or a smaller light-transfer strength.
3. **Brightness.** A plain ratio against the mean clipped paint to near white. Fixed by
   normalising on the 90th percentile and capping the ratio at 1.08; shade darkens the
   colour and the brightest wall keeps the material's own colour.
4. **Rectification fill** (grey or black wedges touching the image border) is labelled
   facade in CMP and was painted dark. Excluded by flood-filling fill pixels from the border.
5. **Level 2 vs Level 1:** relief and joint shading make tile and brick look more
   real; paint barely changes. Contact shading and grain are subtle. My judgement only:
   Level 1 for paint, Level 2 for tile, stone and brick. The owner decides.
6. **Not tested:** perspective (CMP is rectified; perspective is the homography in
   `spikes/measure`), the photo's colour cast, glass and metal railings, and Indian houses.
