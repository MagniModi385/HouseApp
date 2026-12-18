# How the numbers are made

Plain description of the measurement and quantity calculations, with a worked example.
Code: `backend/app/services/measurement.py` (areas), `quantity.py` (how much to buy),
`variant_quantities.py` (one design's whole list). Costs come in Phase 8 and will be added here.

## 1. From a photo to an area

1. The user marks the four corners of a flat wall. The wall is straightened into a true
   rectangle with a 4-point homography.
2. The rectangle gets a scale (metres per pixel) from one of four methods. Each carries an
   uncertainty that follows every figure as a low and a high value:

   | Method | The user gives | Uncertainty |
   |---|---|---|
   | A | the wall's width and height | ±3% |
   | B, measured | a known length on each axis | ±5% |
   | B, default | a standard door (3 ft × 7 ft) as a ruler | ±10% |
   | C | one length only (refused when the wall is seen at a steep angle) | ±15% |

3. Each outline is straightened the same way and measured by its label: windows, doors and
   gates are cut out of the walls they sit on; a parapet or compound wall counts both sides
   when marked; a pillar is height × width × exposed faces (π × width × height when round);
   a railing or roof edge is a running length (area = length × height); trees, cars and poles
   in front are not measured.
4. A side of the house can be measured from a photo, copied from another side, typed in
   (width × height minus openings, ±3%) or left out. Nothing is dropped silently: every
   unmeasured part gives a warning.

## 2. From an area to a shopping list

Every material in the catalogue has a calculation method. A line is one material on one part
of the house, measured as an area *A*, a length *L* or one item.

| Method | Used for | Needed | Bought as |
|---|---|---|---|
| `coverage` | paint, texture, primer, putty, adhesive, grout | A × coats ÷ coverage per coat × (1 + waste) | the cheapest mix of the pack sizes that covers it |
| `area` | stone cladding, panels | A × (1 + waste) | whole sheets, or steps of 0.1 m² |
| `pieces` | tiles | pieces = ⌈A ÷ piece area × (1 + waste)⌉ | whole boxes |
| `length` | railings | L × (1 + waste) | steps of 0.1 m |
| `count` | items | ⌈N × (1 + waste)⌉ | the same |

- **Pack mix.** The cheapest combination of pack sizes (ties: least over-buying, then fewest
  packs). It can pick a bigger pack over an exact fit of small ones when that costs less.
- **One purchase per material.** The "What to buy" list adds up every line of the same
  material (and colour, and tile size) and rounds packs once for the whole house, not once
  per wall.
- **Helpers.** A material lists its accessories (tile adhesive and grout for tiles, primer for
  texture). They are bought over the same area by their own method.
- **Layering.** A "part of a wall" zone that has a material is cut out of its wall in that
  design, so the wall's material is bought only for what is left. The zone's own area is
  counted once, in its own line. A zone with no material changes nothing.
- **Preparation** follows the wall's condition today (`prep_rules` in
  `backend/app/data/default_materials.json`):

  | Condition | Added for paint and texture |
  |---|---|
  | Painted, good | wash and dry (labour) |
  | New plaster | putty (2 coats), primer, sanding (labour) |
  | Painted, peeling | scraping (labour), putty (2 coats), primer |
  | Bare brick | a warning that plastering is needed first. Plastering is civil work and is **not** estimated |

  A rule never adds a material the line already has as an accessory.
- **Warnings.** A material heavier than 25 kg/m² on a balcony or parapet: "check with a
  structural engineer". Tiles on a parapet: "waterproofing needed".
- **Working.** Every line keeps its working in words, e.g.
  `45.3 m² × 2 coats ÷ 12 m²/L × 1.1 = 8.3 L → 2 × 4 L + 1 × 1 L = 9 L`.

## 3. Worked example (also a test: `test_variants_api.py`)

An 8 m × 6 m wall (method A) with a 1.6 m × 1.7 m window. Exterior emulsion, premium:
12 m²/L per coat, 2 coats, 10% waste. Packs 1 L ₹520, 4 L ₹1,900, 10 L ₹4,600, 20 L ₹8,800
(sample prices, decision D2).

| Step | Result |
|---|---|
| Wall net of the window | 48.0 − 2.74 = 45.26 m² (±5%) |
| Paint needed | 45.26 × 2 ÷ 12 × 1.10 = 8.30 L (7.9 to 8.7 L) |
| Cheapest pack mix covering 8.30 L | 2 × 4 L + 1 × 1 L = 9 L, ₹4,320 (one 10 L pack would be ₹4,600) |

Add a stone zone over the lower half (8 m × 3 m = 24 m²): the zone takes 23.31 m² (24 m² less
the part the window overlaps) and the wall's paint area drops by exactly the same amount,
to 21.94 m².

## 4. Rates

Every rate in the seed catalogue is a **sample value** for development (decision D2) and says
so in `rates_source`. An administrator can edit a rate; the edit is dated. The catalogue
rates are replaced by real ones before any cost is shown to a customer (Phase 8).
