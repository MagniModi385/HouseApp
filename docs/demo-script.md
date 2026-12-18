# Demo script (milestone M1)

About ten minutes. Run it on a desktop browser, then on a phone (390 px wide). Needs `make up`
(Docker) and a photo of a house, at least 720 x 1000 pixels. The sample prices are not real.

Setup, once: `make up`, open http://localhost:5173. The photo check uses the built-in fake model
unless you set a real one (`make local-vision` prints the settings for the local Qwen3-VL).

| # | Do | See |
|---|---|---|
| 1 | **Create an account** (name, e-mail, password) and a project called "Our house" | The project page with 8 steps |
| 2 | Step 1: set the number of storeys and the wall condition today ("Painted, peeling") | "Saved" |
| 3 | Step 2: add the photo (tag it "front") | The photo is accepted; blurry, dark or tiny photos are refused with advice |
| 4 | Step 3: choose **Wall**, press Draw, click the four corners, Finish. Choose **Window** and outline a window. Press Save | The outlines are kept; drag a corner to **fix a region**; Undo puts it back |
| 5 | Step 4: press **Add a wall**, move its four corners onto the wall's corners. **Calibrate with the door**: pick "A standard door", mark the door's height. Or type the wall's width and height. Save | Wall area in square feet first, with ± |
| 6 | Step 5: choose a paint and a colour for the wall; **Use for all walls** if there are several | "What to buy" with the working (litres, packs) |
| 7 | Press **Copy this design**, rename it "Stone", and give the lower part (a "part of a wall" outline) a stone cladding | Two designs, each with its own list |
| 8 | Step 6: **Make preview**. Drag the slider; switch to Side by side; change "Light comes from" | The photo with the new materials; trees and cars stay in front |
| 9 | Step 7: **Work out the estimate** for each design | Total, low to high range, lines that open to show their formula, "Advisory estimate, not a quotation" |
| 10 | **Edit a rate** (paint price per litre) and wait | The total changes; the line says "your own" |
| 11 | Scroll to **Compare designs** | Both designs side by side, per category |
| 12 | Step 8: **Make a report**, then **Download PDF** | A PDF: photos, preview, numbered parts, measurements, what to buy, costs, rates used, assumptions, blank notes page |
| 13 | Change a colour in step 5 and look at steps 6 and 7 | **Out of date** appears; "Update" makes a new one, the old report stays in the list |

Automated versions of the same path: `cd e2e && npm run materials` (desktop, steps 1 to 8 end to
end) and `npm run phone-steps` (phone, steps 5 to 8). The first needs a photo in `E2E_PHOTO`.
