# Material guidance

What the app says about which materials suit which part of the house (plan Phase 11). It is
**general advice, not engineering**: a simple, rule-based second opinion in plain language.
Nothing here replaces a structural, fire-safety or waterproofing opinion from someone who has
seen the building, and the report says so.

## What it does

* **Per part type** (`GET /projects/{id}/guidance/materials?label=wall`): the catalogue
  materials that can go on that part, ranked best first for the project's climate and number of
  storeys, each with a score, a verdict, short reasons for and against, and warnings.
* **Per design** (`GET /variants/{id}/guidance`): for every outlined part of the house (and
  every typed-in side): the best three materials, and, if the design has chosen a material for
  that part, a verdict and warnings for it. A flat list of all warnings comes with it.
* **In the PDF report**: a section *Notes on your choices* (after section 2), and the
  materials table shows how long each material lasts, its weight, how to look after it and what
  it suits.

Every part type the catalogue has a material for gets at least one recommendation with reasons.
The one exception today is **window**: the catalogue has no window finish yet, so a window shows
a short note instead of a recommendation.

## Climate

Each project has an optional `climate` (project settings; `PATCH /projects/{id}`):

| Value | Name on screen | Meaning |
|---|---|---|
| `none` (default) | Not chosen | General advice only |
| `coastal` | Near the sea | Salty air, damp and strong sun |
| `heavy_rain` | Heavy rain | Long wet seasons: damp walls, moss and mould |
| `hot_dry` | Hot and dry | Strong sun, dust and big swings between day and night |
| `cold` | Cold | Winter frost; water that freezes inside a surface can crack it |

An unknown value is refused (422). The number of storeys (`project.storeys`) also feeds the
rules (for example the fire-rated core for panels on 3 or more floors).

## Score, verdict and warnings

* Every material starts at **50**. Each rule that applies adds or subtracts points. The result is
  kept between 0 and 100.
* **Verdict**: `good` (65 or more), `ok` (45 to 64), `caution` (below 45). Labels shown to the
  user: *Good choice*, *Fine, with care*, *Think twice*.
* A **warning** has a `code`, a plain-language `message` and a `severity`:
  * `caution`: think again. The verdict becomes `caution` whatever the score was.
  * `note`: something to arrange or look after. The verdict can be `ok` at best, never `good`.
* The score is held inside the band of its verdict, so sorting by score always agrees with the
  verdict. Ranking is **best first, ties broken by name** (then slug), so it never reshuffles.
* Reasons (`pros`, `cons`) come from the rules that apply. The climate rules come first (they are
  the most specific), then the material rules, then the general ones. Duplicates are dropped and
  each list is cut to 4 sentences (`scoring.max_reasons`). If nothing applies at all, the
  catalogue's own `suitability` sentence is used so no recommendation is ever without a reason.
* A material that the catalogue does not list for a part (`applicable_labels`), or that is
  switched off (`active`), is never offered. A chosen material is still judged even if it was
  switched off later.
* Colour rules (dark, light) use the colour chosen for the part (`options.colour_hex`). With no
  colour chosen they use the material's swatch, which is what the preview shows. When ranking
  (nothing chosen yet) colour rules do not apply.

## The rules file: `backend/app/data/guidance_rules.json`

Everything above is data. The code only reads it. A mistake (unknown slug, category or part,
bad placeholder, duplicate id, sentence over 170 characters, ...) stops the file from loading
and fails the tests (`check_rules` in `app/services/guidance.py`).

```
meta                     a note
climates                 name + one sentence for none, coastal, heavy_rain, hot_dry, cold
scoring                  base, min, max, good_min, ok_min, max_reasons, verdict_labels,
                         severity_default_scores (used when a warning rule has no score)
no_material_notes        what to say for a part the catalogue has nothing for (window, default)
suitability              general rules, no climate: which materials suit which parts
climate_rules            the same shape, but each names the climates it applies in
warning_rules            rules that also raise a warning
```

### A rule

```json
{"id": "coastal-stainless",
 "when": {"climates": ["coastal"], "materials": {"slugs": ["metal-railing-ss304"]}},
 "score": 16,
 "pros": ["Stainless steel 304 stands up to salty air far better than ordinary steel."],
 "cons": ["Rinse it with fresh water now and then to keep it bright."]}
```

All the conditions in `when` must hold (they are combined with AND). A rule with no `when`
conditions would apply to everything, so write at least one.

| Condition | Meaning |
|---|---|
| `materials.slugs` / `materials.categories` | The material's slug is in `slugs` **or** its category is in `categories`. Leave `materials` out for any material |
| `labels` | The part type: `wall`, `custom_zone`, `parapet`, `compound_wall`, `pillar`, `balcony`, `roof_edge`, `railing`, `gate`, `door`, `window` |
| `climates` | One or more of `coastal`, `heavy_rain`, `hot_dry`, `cold`. Required in `climate_rules`, not allowed in `suitability` |
| `storeys_min` | The project has at least this many storeys |
| `heavy` | `true`: the material's `weight_kg_m2` is **above** the catalogue's threshold (`meta.heavy_threshold_kg_m2` in `default_materials.json`, 25). The same threshold and test as the quantity warning |
| `durability_years_min` / `_max` | Inclusive limits on the catalogue's durability |
| `weight_kg_m2_min` / `_max` | Inclusive limits on the catalogue's weight |
| `lightness_min` / `_max` | The colour's lightness, 0 (black) to 100 (white), as CIE L\* of the sRGB colour. Needs a known colour. Dark means 45 or less, very light 82 or more |

Effects: `score` (whole number, may be negative), `pros`, `cons` (lists of short sentences). A
**warning rule** also has `code` (UPPER_SNAKE_CASE, unique), `severity` (`caution` or `note`) and
`message`; its `score` is optional (the default comes from `scoring.severity_default_scores`).

Sentences may use these placeholders: `{material}` (the material's name), `{part}` (the part
type in lower case), `{durability_years}`, `{weight_kg_m2}`, `{storeys}`, `{heavy_kg_m2}`.

### Writing style

Short sentences a homeowner understands. No jargon, no codes, no brand abbreviations (say
"wood-look boards", not "WPC"; say what to do, not only what is wrong). Each sentence ends with
a full stop and is at most 170 characters.

### How to add a rule

1. Decide which list. A fact that holds anywhere (a material suits a part): `suitability`. A fact
   that depends on the climate: `climate_rules`. Something the user must do or check: a
   `warning_rules` entry.
2. Copy a neighbouring rule, give it a new unique `id` (or `code`), and set `when`.
3. Use real slugs and categories from `default_materials.json`, and real part types.
4. Run `pytest app/tests/test_guidance.py`. The file-validity tests will point at a typo. Add a
   test for the behaviour in the same file (one sentence of what the homeowner should see).
5. A new catalogue material needs at least one `suitability` rule that names its part types, or
   the test `test_every_material_on_every_part_it_is_listed_for_has_a_general_reason` fails.

### Rules today

| | Rules that apply |
|---|---|
| General (`suitability`) | 45 |
| General warnings | 6 |
| Coastal | 14 climate rules + 3 warnings |
| Heavy rain | 15 climate rules + 3 warnings |
| Hot and dry | 15 climate rules + 2 warnings |
| Cold | 14 climate rules + 1 warning |

### Warning rules

| Code | Severity | When |
|---|---|---|
| `HEAVY_MATERIAL_CHECK_STRUCTURE` | caution | Material heavier than the catalogue threshold on a balcony or parapet. **Same code, threshold and wording as the quantity warning** |
| `HEAVY_MATERIAL_CHECK_WALL` | note | A heavy material on a wall, zone, pillar, compound wall or roof edge |
| `TILES_ON_PARAPET_WATERPROOFING` | note | Tiles on a parapet. Same code as the quantity warning |
| `GLASS_RAILING_NEEDS_SAFETY_GLASS` | note | Glass railing: 12 mm toughened laminated glass and a strong fixing |
| `GLASS_SPIGOT_NEEDS_STRONG_EDGE` | note | Frameless glass railing with spigots |
| `GLASS_FIXINGS_NEAR_SEA` | note | Glass railing, coastal: stainless fixings |
| `MILD_STEEL_RUSTS_NEAR_SEA` | caution | Mild steel railing, coastal: stainless steel 304 is better |
| `WPC_NEEDS_CARE_IN_WET_WEATHER` | note | Wood-look (WPC) boards, coastal or heavy rain |
| `ACP_NEEDS_FIRE_RATED_CORE` | caution | Aluminium composite panels on 3 or more storeys |
| `DARK_COLOUR_ABSORBS_HEAT` | note | Hot and dry, paint or texture colour with lightness 45 or less, on a wall-like part |
| `LIGHT_COLOUR_SHOWS_STAINS` | note | Heavy rain, paint or texture colour with lightness 82 or more, on a wall-like part |
| `ROUGH_SURFACE_HOLDS_DIRT_IN_RAIN` | note | Heavy rain: rough-cast texture and stone cladding |
| `ROUGH_SURFACE_HOLDS_DUST` | note | Hot and dry: rough-cast texture and stone cladding |
| `FROST_CRACKS_THIRSTY_TILES_AND_STONE` | note | Cold: tiles and stone cladding (choose low-absorption ones) |

### The quantity warnings

`GET /variants/{id}/quantities` and the assignments response keep their own warnings
(`HEAVY_MATERIAL_CHECK_STRUCTURE`, `TILES_ON_PARAPET_WATERPROOFING`, ...), unchanged. The
guidance reuses the same two codes, so a screen that shows both can drop a guidance warning whose
`code` and `material` it already shows. The report does this: under *What to buy* it leaves out a
quantity warning that *Notes on your choices* already carries.

## API

* `GET /api/v1/projects/{project_id}/guidance/materials?label=wall`: `label` is required and is
  one of the part types above (anything else, `occluder` included, is `422 LABEL_INVALID`). The
  answer lists `materials` best first; `note` is set when the catalogue has nothing for the part.
* `GET /api/v1/variants/{variant_id}/guidance`: `parts` (one per outlined part, plus one per
  typed-in side) each with `recommendations` (up to three, never a `caution` one unless there is
  nothing else) and `assigned` (the chosen material's verdict, reasons and warnings, with its
  `options`, or `null`), and `warnings`: every warning of the chosen materials, part by part.
  Parts are the ones in the report: trees and cars are left out, a side that copies another is
  not repeated, a side that is left out or has no typed-in size has no part.

Both are owner-only (another user's project or design is a 404).

## Limits

* It is advice from general rules about materials, not a survey of the building. It does not
  know the wall, the foundations, the local code, the exact micro-climate or the quality of a
  product.
* Scores and wording are development judgements (like the sample rates). Have them reviewed by
  someone who knows the trade before showing them to customers.
* Four climates are coarse on purpose. A place can be both coastal and rainy; the user picks the
  one that worries them most.
* The catalogue has no window materials, so windows get a note and no recommendation.
* The seed catalogue is small (15 pickable materials); the advice is only as wide as that.

## Deferred

* P11.3 (an LLM paragraph "why these materials", from the structured data only): not built.
* P11.4 (a swatch viewer): not built.

## Tests

* `app/tests/test_guidance.py`: pure tests. Rules-file validity against the seed catalogue,
  ranking order and determinism, every warning rule, climate effects, every part has a
  recommendation.
* `app/tests/test_guidance_api.py`: climate on the project, both endpoints, ownership.
* `app/tests/test_reports_api.py`: the notes section and the table in the PDF.
