# Real exterior photos with known dimensions (research, 2026-12-18)

Purpose: a small set of real exterior house photos where the real-world size of the wall, windows and door is
known, so the photo-based area estimate can be checked for error. Nothing in the product was changed.

Files are stored outside the repo in `D:\Quickflow\temp\real-houses\` (one folder per building, with a
`SOURCES.md` giving URL, licence, author, date and dimensions for each file). Do not commit them without
adding the licence lines to `fixtures/README.md` (plan rule: every photo needs a source and licence line).

## Short version

* Found 4 usable buildings, all in the USA. No South Asian pair could be found (see "What is still missing").
* Best: a Coronado, California bungalow documented by the US Historic American Buildings Survey (HABS). It has
  three straight-on photos (front, side, back) and one measured drawing with all four elevations. All public domain.
* Second: a photogrammetric HABS drawing of a bungalow in Idaho with a graphic scale bar and a near-frontal photo.
* The drawings carry a drawn scale, not printed dimension strings. All figures below are my measurements of the
  drawings in pixels against the scale, accurate to about 0.1 ft (3 cm) per edge. They are not tape measurements.
* No ready-made dataset of exterior photos with metric wall, window and door sizes exists that I could find.

## Shortlist (best first)

| # | Building and place | Photo(s) | Drawing / dimension source | Angle quality | Same facade as drawing? | Licence | Downloaded |
|---|---|---|---|---|---|---|---|
| 1 | Heilman Villas bungalow, 1060 Seventh St (drawing is unit 1070, "1060 sim."), Coronado, California | HABS CA-2341-D-1 front (NE, drawing "east"), -2 side (NW, "north"), -3 back (SW, "west") | HABS CA-2341-D sheet 1 of 1, plan, section and 4 elevations at 1/4"=1'; NRHP nomination gives floor area | Front: straight-on, level, large-format camera. Side and back: straight-on. Black and white | High. Window and door proportions match to 1 to 2 percent on all three views (checked). Small risk: unit 1060 photographed, 1070 drawn | Public domain (Commons tag, US federal / NPS work) | yes, folder 01 |
| 2 | High Valley Work Station "Small Bungalow", Building 1132, Boise National Forest, Idaho | HABS ID-60-2 north side (near-frontal, mild angle), -1 three-quarter view | HABS ID-60, stereo-photogrammetric plot (June 1984) of west and north elevations, with graphic scale bar in feet and metres | North photo: nearly straight-on, about 15 degrees off, fence in foreground. Black and white | High. North wall, chimney, windows and porch all match | Public domain (Commons tag). Contractor-made drawing, see note | yes, folder 02 |
| 3 | Garden Valley Work Station "Large Bungalow", Building 1125, Boise National Forest, Idaho | HABS ID-57-1 three-quarter view (SE corner) | HABS ID-57, same photogrammetric method and scale bar: south and east (front, porch, door, two window pairs) elevations | Oblique, about 40 degrees. Trees on both sides. Black and white | High that it is the same house and front porch. Front face is foreshortened | Public domain (Commons tag). Contractor-made drawing, see note | yes, folder 03 |
| 4 | NIST Net-Zero Energy Residential Test Facility, Gaithersburg, Maryland | One front (south) photo, partly cropped, taken from above in snow | NIST Technical Note 1847, Table 1: wall area and glazing area for each of the four facades | Roughly frontal for the dormer and porch, shot from above, left side cut off, snow and bare trees behind, colour | Medium. Published numbers cover the full south wall, the photo shows only about its right two thirds | Public domain (NIST, US federal) | yes, folder 04 |

Licence notes. All four use the Commons "Public domain" tag. For #2 and #3 the title block names a private
contractor (Dennett, Muessig, Ryan & Associates, for Boise National Forest) rather than NPS staff. HABS/HAER
documentation is placed in the public domain and the Library of Congress lists no known restrictions, but the
Commons wording ("work of an NPS employee") is a generalisation. I regard the risk as low and would still note it.
No CC BY or CC BY-SA files were needed, so no attribution is legally required; credits are in `SOURCES.md` anyway.

## Ground-truth figures

Method. Each drawing was downloaded at full size and measured in pixels along rows and columns.
* #2 and #3 have a graphic scale bar: 20 ft measured as 2004 px and 2002 px, so 100.2 and 100.1 px per ft.
* #1 has the note "1/4 inch = 1 foot" and the same 400 dpi scan (14460 px wide), giving 100.3 px per ft.
  Cross-check: the NRHP nomination states 480 sq ft for these bungalows; the footprint on the plan is 2413 x 2004 px,
  which at 100.3 px per ft is 24.1 x 20.0 ft = 481 sq ft.
* Line width is 6 to 9 px (0.06 to 0.09 ft), so each edge is good to about 0.1 ft. Scale error is about 0.3 percent.
* "Sash" means the glazed frame. "Casing" means the outer trim around the opening. Which one your product calls
  the window area is a decision for you; both are given. Heights are above ground line on the drawing.

### 1. Heilman Villas bungalow, one storey, flat roof behind a stepped parapet, stucco

Front wall (drawing "east", photo -1). 1 door, 2 identical windows, clay-tile hoods over each.

| Quantity | Feet | Metres |
|---|---|---|
| Wall width (outer face to outer face) | 24.0 | 7.32 |
| Height to lowest parapet step | 12.4 | 3.78 |
| Height to upper parapet step | 13.2 | 4.02 |
| Height to centre peak / corner finials | 13.9 / 14.0 | 4.24 / 4.27 |
| Gross wall area (silhouette to the ground line) | 315 sq ft | 29.3 sq m |
| Window, sash (each, 2 windows) | 3.0 x 3.95 = 11.9 sq ft | 0.91 x 1.20 = 1.10 sq m |
| Window, with casing, without sill (each) | 3.9 x 4.5 = 17.4 sq ft | 1.19 x 1.36 = 1.62 sq m |
| Window sill height above ground | 3.65 to 3.95 | 1.11 to 1.20 |
| Door leaf (glazed) | 3.5 x 6.5 = 22.5 sq ft | 1.06 x 1.97 = 2.09 sq m |
| Door with casing | 4.4 x 7.0 = 30.5 sq ft | 1.33 x 2.13 = 2.83 sq m |
| Door threshold above ground | 1.4 | 0.42 |

Net wall (gross minus openings) is about 250 sq ft with casings removed, or about 269 sq ft with only sash and leaf removed.

Back wall (drawing "west", photo -3): width 24.0 ft; parapet 13.3 ft flat, centre peak 14.0 ft. Door casing
3.5 x 7.2 ft, leaf 2.5 x 6.5 ft. Window A casing 3.05 x 4.4 ft (sash 1.8 x 3.1). Window B casing 3.6 x 4.9 ft (sash 2.75 x 3.95).
A small basement vent sits below. Side wall (drawing "north", photo -2): width 20.0 ft (measured 20.0 to 20.2);
parapet steps 12.6 / 13.2 ft, peak 14.1 ft. Arched leaded window casing 6.1 x 4.6 ft. Casement window casing 4.0 x 3.3 ft.
Two small utility boxes on the wall.

Storeys: 1. Floor area: 480 sq ft (NRHP, courtyard bungalows) and 481 sq ft measured on the plan.

### 2. High Valley "Small Bungalow" (Building 1132), one storey, hip and gable metal roof, aluminium siding

North wall (the wall in the straight-on photo): corner to corner about 40.0 ft (12.2 m), of which about 33.9 ft
(10.3 m) is enclosed wall and the rest a recessed porch bay. Siding from the eave line to the top of the foundation
about 8.6 to 8.9 ft (2.6 to 2.7 m); about 1.9 ft of concrete foundation shows below it on the left end (the ground slopes).
A brick chimney rises through the wall. Windows, casing size (all within about 0.15 ft):

| Window | Casing width x height | Notes |
|---|---|---|
| W1 (left) | 3.8 x 4.7 ft (with sill), sash 3.0 x 3.7 ft | 6/1 double hung |
| Triple window | 10.4 x 5.1 ft overall | three 6/1 double-hung sashes |
| Two small windows (right of chimney) | about 3.1 to 3.2 x 2.7 ft each | 3/1 sash |

The north photo has no door; the front door is on the west (porch) elevation, which is in the three-quarter photo only.
Storeys: 1.

### 3. Garden Valley "Large Bungalow" (Building 1125), one storey over basement, wood shingle roof, clapboard

East (front) elevation, seen obliquely in the photo: porch 21.1 ft (6.4 m) between the two concrete piers;
house body about 28 ft (8.5 m) overall including the side chimney; front door casing about 4.0 x 6.8 ft with a screen
door leaf about 2.7 to 3.0 ft wide; two window pairs, each about 6 ft wide x 4.9 ft high, made of two 1/1 double-hung
sashes of about 2.5 ft; porch floor about 2.4 ft above grade; front gable ridge about 17 ft (5.2 m) above grade.
Accuracy about 0.2 ft because the elevation has many overlapping planes. Storeys: 1 plus basement.

### 4. NIST NZERTF (published by NIST, no pixel measuring needed)

Two storeys over a full basement. Living area about 250 sq m (2700 sq ft); conditioned floor area 390 sq m (4200 sq ft).

| Facade | Gross wall area | Glazing area | Glazing share |
|---|---|---|---|
| South (front, shed dormer plus deep porch) | 71.3 sq m (767 sq ft) | 16.5 sq m (178 sq ft) | 23.2 % |
| North (rear) | 71.3 sq m (767 sq ft) | 11.7 sq m (126 sq ft) | 16.4 % |
| East | 83.7 sq m (901 sq ft) | 6.2 sq m (67 sq ft) | 7.4 % |
| West | 83.7 sq m (901 sq ft) | 4.2 sq m (45 sq ft) | 5.0 % |
| Total | 310 sq m (3336 sq ft) | 38.6 sq m (416 sq ft) | 12.5 % |

Source: NIST TN 1847, section 3.1.3.1, Table 1 "Exterior Window Distribution". The note does not say if the wall area
is gross or net of openings, or if the glazing area includes frames; ask before using as a strict target. Front width
and storey height are not given as lengths in the text (the drawings are figures in the PDF; I did not extract them).

## Caveats

* Orthographic drawing versus perspective photo. #1 and the near-frontal #2 photos are close to head-on, so
  the error from perspective is small, but not zero. #3 and the NZERTF photo are oblique and partial: use them
  only as an "angled shot" stress test, and compare against the drawing, not against a rectified wall.
* The drawings give no printed dimension strings. Every length is my reading of a line on a scaled drawing.
  A 0.1 ft error on a 3 ft window is 3 percent, well inside a 10 percent target but not negligible.
* The Coronado drawing is for unit 1070; the photographed unit is 1060 ("similar"). Front proportions match
  the photo to 1 to 2 percent. One doubt: the NRHP nomination says the Seventh Street bungalows are slightly deeper
  (528 sq ft, which would be 24 x 22 ft), but the HABS plan and the side photo both fit 20 ft depth. Front width
  (24 ft) is the same either way; only the side wall length is affected.
* Parapet and finials: the "wall height" depends on where the app puts the top of the wall (the lowest step,
  the average, or the finials). The area on the front is 315 sq ft for the true outline, so decide the definition
  before scoring.
* Photos are black and white, scanned film with a black frame and a handwritten HABS number in the border. Crop
  the border. They are cleaner than phone photos: no lens distortion beyond mild wide-angle vignetting, no clutter.
  The front photo has bushes over the bottom of the wall and a small step in front of the door.
* The photos and drawings are from the 1980s to 1990s survey, not today's condition.
* Door and window casings carry the tile hoods on the Coronado front; the hood is above the opening and does not change
  the openings.
* The Library of Congress site blocked automated access (HTTP 403 to a request with a plain research user agent),
  so I did not read the HABS written data pages (they may state dimensions in words) and did not try to get around it.
  All images came from the Wikimedia Commons copies.

## What is still missing

1. No South Asian pair. Searches for Kerala tharavad and nalukettu drawings, Laurie Baker houses, Gujarat and
   Sikkim vernacular-house papers and Nepal post-earthquake design catalogues found drawings but no openly licensed
   photo of the same built house with numbers, or no numbers at all (the Gujarat paper has elevations and photos but no
   dimensions). The Nepal DUDBC / UNDP design catalogue has plans and 3D views of prototype houses, not photos
   of the built ones, and its licence was not confirmed.
2. Colour photos taken with a phone, with trees, cars and wires in front, as the app will see them.
3. Typical Indian construction: flat RCC roof with a parapet, sunshades, grilles, shutters. The Coronado stucco
   parapet house is the nearest in outline.
4. A two-storey house straight-on with numbers (NZERTF has areas but only an oblique photo).
5. Door and window sizes as published numbers rather than my reading of a drawing.

## Leads found but not pursued (not downloaded)

* GT-LOD3 benchmark (CC BY 4.0 per search snippet; point clouds and images with 32 reference LoD3 building models in
  two countries) and the ReLoD3 / Texture2LoD3 data on Zenodo, record 15178144 (CC BY 4.0, verified on the record
  page; 27 LoD3 models of Munich buildings with 1 to 3 cm accuracy plus Google Street View panoramas and masks, 575 MB).
  These have real metric window and door geometry but are European multi-storey buildings, mostly street-view
  based, so they test a different problem. I did not check file contents.
* CMP Facade Database, hznu_facade, eTRIMS: pixel labels for windows and doors only, no metric ground truth.
* DOE Solar Decathlon construction-drawing PDFs (solardecathlon.gov). Title blocks are stamped "project is public domain".
  Photo licences were not checked. Modern small houses; could give a colour photo plus dimensioned drawing
  with some more work.
* HABS VA-1414 Lustron House (Arlington, Virginia): photographs exist, including one "with scale". I could not confirm
  measured drawings or dimensions, so I left it.

## My view

For the specific question "how far off are the photo-based wall, window and door areas on a real facade", the
Coronado bungalow is good enough on its own: three straight-on photos of one house with a measured scaled drawing,
and reference sizes good to about 3 percent. The High Valley bungalow is a decent second. That is enough to
check an accuracy target of about 10 percent for wall width, wall area and the window and door area on frontal
shots.

It is not enough to claim the app works on the owner's real use case. These are American, black and white film
photos of clean houses. The owner should still tape-measure at least one or two real Indian houses (front width, storey
height, one door, two windows, plus a photo from a phone at the usual distance) to confirm the result under the
actual camera, construction type and clutter. Treat these four as the first checkpoint, not the acceptance test.
