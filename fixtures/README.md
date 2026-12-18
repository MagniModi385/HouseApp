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

**P0.2 / P0.3 partly covered by public datasets (2026-12-18).** Real photos of
Indian houses with tape measurements are still needed for the measurement gate
(P0.4): no public dataset gives real wall dimensions.

## Datasets

Downloaded to `temp/datasets/` outside the repo; not committed (CC BY-SA, large).

| Dataset | What | Licence and credit | Use |
|---|---|---|---|
| CMP Facade Database (base 378 + extended 228 images; https://cmp.felk.cvut.cz/~tylecr1/facade/) | Rectified facades from cities around the world (mostly European apartment buildings). Label maps with 12 classes: 1 background, 2 facade, 3 window, 4 door, 5 cornice, 6 sill, 7 balcony, 8 blind, 9 deco, 10 molding, 11 pillar, 12 shop (confirmed against `label_names.txt` in the official base zip, 378 images, downloaded 2026-12-18) | **CC BY-SA** (official page). Cite Tylecek and Sara, "Spatial Pattern Templates for Recognition of Objects with Regular Structure", GCPR 2013. The Hugging Face mirror `Xpitfire/cmp_facade` says MIT; follow the original licence | P0.6 render spike (done on the 114-image eval split of the mirror); P0.5 IoU for the model options; P0.3 labels (map to ours: facade to `wall`, window, door, balcony, pillar) |
| LabelMeFacade (https://github.com/cvjena/labelmefacade, 945 images) | Perspective scene photos; classes building, window, door, sky, road, pavement, vegetation, car | Non-commercial and research only; check LabelMe copyright | Not downloaded yet. Candidate for perspective photos with trees and cars (occluders) |
| Roboflow "exterior walls" and similar | Instance masks | CC BY 4.0 (one page); classes unconfirmed; needs an account to download | Not used |

None of these has Indian low-rise houses, real measurements, HEIC files or night/dusk
photos; those cases (§8 scenarios 5, 6, 7, 27, 29) still need real photos.

## Photo table

| File | Scenario | Source / licence | Real measurements recorded | Ground truth |
|---|---|---|---|---|
| _none yet_ | | | | |
