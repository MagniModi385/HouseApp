# Testing guide: does it do what the problem statement asks?

Written for the owner, who will test the application by hand. Follow it from top to bottom. About
90 minutes the first time, plus the tape-measure test (part 5) if you want to check the numbers
against a real house.

Each test says **Do**, **You should see** and which part of the problem statement it checks
(`PS 5.1` and so on are the section numbers in `docs/AI-Based Exterior House Renovation & Cost
Estimation System.md`). Tick the box, or write what happened. Part 8 says what to send back.

---

## 1. Before you start

### 1.1 Start the application

```bash
make up                # the application, at http://localhost:5173 (first start takes a few minutes)
make segmenter         # optional: turns on "Outline with help" (click or box a part and it outlines it)
```

`make segmenter` downloads a model the first time (a few minutes); after that the first click on a
photo takes about 4 seconds and later ones under a second. Without it the "Outline with help" button
says it is not available, and you draw outlines by clicking the corners yourself.

Stop it with `make down` (your data stays). `docker compose down -v` deletes all data: only use it
for a fresh start.

### 1.2 The automatic photo check: fake or real

Out of the box the check is a **stand-in that accepts every photo**. The size, sharpness and file-type
checks still work, but a photo of a living room or a skyscraper will *not* be refused. To test refusing
those (test 2.4) switch on the real check:

1. Create a file called `.env` in the repository root (it is ignored by git) with these lines, and put
   your Groq key after the `=`:

   ```
   AI_VISION_PROVIDER=openai_compat
   AI_VISION_BASE_URL=https://api.groq.com/openai/v1
   AI_VISION_MODEL=qwen/qwen3.8-27b
   AI_VISION_IMAGE_FIRST=true
   AI_VISION_TIMEOUT_SECONDS=120
   AI_VISION_API_KEY=
   ```
2. `make up` again.

The free Groq plan allows about 95 photos a day and wants about 20 seconds between photos. If the app
says **"Automatic check delayed"**, that is this limit: wait a minute and press **Check again**. Use test
photos only; photos of real customers should not go to a free hosted service.

### 1.3 Become an administrator (only for test 9.3, the AI limits)

Register first (test 1.1), then `make create-admin EMAIL=you@example.com`. A **Settings** link appears.

### 1.4 What to have ready

- **3 to 5 photos of houses**, ideally 1000 pixels or more on the long side (portrait or landscape; anything from 640 x 480 up is accepted), taken from across
  the road, in daylight, the whole house in the picture. Include: one plain front view of a bungalow or
  small house, one two-storey house, one with a balcony or railing, one with a tree or a car in front.
- **Photos that should be refused:** a very blurry one, a very small one (under 640 x 480; one between 640 x 480 and about 1000 x 720 is kept with a note "The photo is small"), a very dark
  one, a living-room photo, a photo of a tall apartment block or a shop, a screenshot, a PDF renamed to `.jpg`.
- A **second browser** (or a private window) and, if you can, a **phone** on the same network
  (open `http://<this computer's address>:5173`).
- For the accuracy test (part 5): a tape measure and a house you can stand in front of.

### 1.5 What is known not to be there (do not count these as bugs)

| What | Why |
|---|---|
| The suggested parts are a first guess | "Find the parts for me" uses open models (OWLv2, Grounding DINO, Mask2Former, SAM 2.1). It misses some parts and the wall includes the roof, so you review it. A stronger model (SAM 3) is possible later |
| The preview is drawn by code, it is not an AI-generated picture | Decision ADR-002: it keeps the building exactly as it is. It recolours and re-textures the outlined parts and keeps the photo's own light and shade. An optional AI "polish" is a possible later addition |
| Prices are sample prices, GST is a sample too | Marked "sample value" everywhere. You can type your own rates |
| Areas depend on the numbers you type | The app cannot read the real size from a photo alone; it needs the wall's width and height, or a known door or length. A wrong number gives a wrong area |
| Only low-rise houses | Tall buildings, shops, temples and interiors are refused (real check on) |
| Built for one tester | It has not been load-tested, by decision |

---

## 1b. How the steps work, and when you can go on

**A step does not open until the one before it is complete.** Next is greyed out, the later steps in
the list on the left are greyed out with "Finish step N first", and a line above the buttons says what is
missing ("To go on: ..."). Typing the address of a later step sends you back to the step that holds it back.

| Step | It is complete when | If not, it says |
|---|---|---|
| 1 Project details | always (the defaults are fine) | |
| 2 Upload photos | at least one photo passed the checks | "Add at least one photo of the house" |
| 3 Outline the parts | **at least one wall is outlined and saved** (windows and doors are optional but get taken off the wall) | "Outline at least one wall on a photo, then press Save" / "You have changes that are not saved yet" |
| 4 Measure | every wall has its size typed (or measured another way) and saved | "Type the width and height of each wall" |
| 5 Choose materials | at least one part has a material in the design in use | "Choose a material for at least one part" |
| 6 Preview | a preview has been made for the design in use | "Press Make preview" |
| 7 Estimate | the estimate has been worked out | "Press Work out the estimate" |
| 8 Report | last step | |

A warning that something looks odd (a very tall wall, an out-of-date preview) does not stop you. Only a
missing piece does.

**Outlining and measuring in one paragraph.** Step 3 is only drawing: you trace the **whole wall** (windows
included) and, separately, each window and door on top of it. Step 4 turns the drawing into real sizes: the app
makes a **wall frame** from your wall outline (its four corners, which lets it straighten the perspective; drag
them if they are off), and you type the wall's width and height (or use a door, or a known length, as the ruler).
Each outline is attached to the wall frame it overlaps most. Windows, doors and
gates that sit on a wall are **subtracted from that wall's area** and counted on their own, so the order you
draw them in does not matter, and you never cut a hole in the wall outline yourself.

---

## 2. Photos in (PS 5.1)

### 2.1 Create an account and a project  `[ ]`
**Do** open http://localhost:5173, **Register** (name, e-mail, password), create a project with a name.
**You should see** the project's page with eight steps on the left: Project details, Upload photos,
Outline the parts, Measure, Choose materials, Preview, Estimate, Report. Locked steps say what to do first.

### 2.2 Project details  `[ ]`
**Do** step 1: storeys (try 2), how the walls are today, square feet or metres, the climate (try "Near the sea").
**You should see** it saves ("All changes saved" at the top). Areas follow your unit choice.

### 2.3 A good photo  `[ ]`
**Do** step 2: add a good front photo; set its side to **Front**.
**You should see** a progress state, then **Looks good** (or **Usable, with notes** with a reason).
The tips box explains how to take a good photo. Reload the page: the photo is still there.

### 2.4 Photos that must be refused or flagged  `[ ]` *(the interior and apartment ones need the real check, 1.2)*
**Do** add, one at a time: the tiny photo, the blurry photo, the dark photo, the living room, the tall
apartment block, the screenshot, the renamed PDF.
**You should see** the tiny, blurry and renamed-PDF files refused **at once** with a reason and a tip. The
dark one kept with a note. The living room, apartment block and screenshot **can't be used**, with advice
about what to upload instead. A refused photo never blocks you from continuing with a good one.

### 2.5 Guidance and removal  `[ ]`
**Do** remove a photo with the **Remove** button.
**You should see** a question first ("Remove photo" / "Keep it"); nothing is deleted before you confirm.

---

## 3. The building's parts (PS 5.2)

### 3.1 Outline a wall and a window  `[ ]`
**Do** step 3. Press the big **Wall** button, then click around the **whole** wall (a click on each corner) and press
Enter or double-click to finish. Press **Window** and outline one window (it can sit inside the wall outline). Press **Door**
and outline a door. Press **Save**.
**You should see** a checklist at the top right ("1. Trace the whole wall (needed), 2. Windows and doors (optional), 3. Press
Save, then Next") ticking itself off, with counts ("Walls 1, Windows 2, Doors 1"). Choosing a part starts drawing at once;
there is no separate Draw button. Until the wall is saved, **Next** stays shut and says why.

### 3.2 Review and correct  `[ ]`  *(PS 5.2: "review the detected regions, adjust or correct")*
**Do** click an outline to select it; drag a white dot to reshape it; drag a small circle on an edge to add a dot; double-click a
dot to remove it; drag the whole outline; use **Undo**. Under **More tools**: Select, Move the photo, Redo, Fit to screen. On a selected outline,
**More options** has "Cut it out of the wall area", which wall it is on, and Bring forward / Send back.
**You should see** every change at once and Undo bringing the old shape back. **Delete outline** is always visible.

### 3.3a Find the parts for me  `[ ]`  *(PS 5.2: "identify the parts"; needs the segmentation service with its models, see docs/mac-hosting.md)*
**Do** on step 3 with a house photo, press **Find the parts for me** (the button only appears when the service is ready; the
first start after an update takes a minute or two while it loads its models). Wait about 20 seconds.
**You should see** a card "We found N parts" and dashed outlines on the photo: the wall, windows, doors, sometimes a balcony or pillars.
Sure ones are ticked, "check this one" ones are not; the wall is always ticked and says it includes the roof. Untick any that are wrong and press
**Add the ticked parts**: they become normal outlines (unsaved until you press Save). **Undo** removes them all at once; pressing the button
again does not duplicate what you already have.
**Judge honestly, this is a first guess:** from our trials it finds most windows and doors and an outline of the whole building, misses some
(for example a doorway with an arch, small high windows), draws the wall with the roof and steps included, and now and then suggests a
window that is not one. Count what it got right and wrong on 3 to 5 photos and send me the numbers.

### 3.3 Outline with help  `[ ]`  *(needs `make segmenter`)*
**Do** press **Outline with help**, choose a part, click once on a window or door (or drag a box around it), wait for the
suggestion, accept it.
**You should see** a suggested outline in about a second (4 seconds the very first time). A **box** is more accurate than a click.
A suggestion is only a suggestion: you accept or reject it and can still edit it.

### 3.4 Every part type  `[ ]`
**Do** open **More parts** and try balcony, parapet, compound wall, pillar, railing, roof edge, and the "in front" things (tree, car, pole).
**You should see** each one asks for its own details under **More options** (railing height, whether a parapet counts both sides, pillar
faces). Things in front are not measured but stay in front in the preview.

---

## 4. Area estimation (PS 5.5)

### 4.1 Give the wall its size  `[ ]`
**Do** step 4. The app has already put the **wall corners** on the photo (four dots joined by a dashed line, made from the wall you outlined, with the roof
and steps left out; the wall outline itself is hidden here so you only see one shape). If the wall also held a roof or steps, a yellow note says the
corners are a guess: check that each dot sits on a real corner of the wall, drag any that does not, then press **The corners look right**. Type the wall's **Width** and **Height**.
Press **Save**.
**You should see** "What we measured": wall, window and door areas, square feet first, each with "about 6% either way", and
"Windows and doors are taken off the walls". **Next** opens.

### 4.2 When you do not know the size  `[ ]`
**Do** open **I do not know the size** and try **Use my door as the ruler** (needs a door outlined on that wall), then **Mark a length I know**
(drag a line over something you know the length of and type that length).
**You should see** a rougher figure than typed width and height (the door way is about 10% either way, and says a wider or taller door
than the usual 3 x 7 ft makes every area wrong).

### 4.3 Sanity warnings  `[ ]`
**Do** type an impossible height (for example 40 ft on a one-storey house).
**You should see** one short warning ("a wall is taller than the number of storeys allows" or similar). It warns, it does not stop you.

### 4.4 The other sides of the house  `[ ]`
**Do** with a photo of only the front, look under the result.
**You should see** one paragraph: "Only the front is measured, so the estimate covers just that", with two buttons: **Treat the other sides as
the same as the front** and **Leave the other sides out**. Press the first. The whole-house total grows. **More options** has the detail per side
(including typing a size by hand), which wall a frame is on, and Add another wall.

---

## 5. Does it measure a real house correctly? (the accuracy test)

This is the test that matters most for costing. It has so far been checked on one public-domain photo of an American
bungalow (areas within about 5 to 7 percent when the typed numbers were right), never on an Indian house.

1. At a house, tape-measure: the width and height of one flat wall, the width and height of one window, and the height of the
   door. Write them down.
2. Photograph that wall from across the road, straight on, not at a steep angle, the whole wall in the frame.
3. In the app: upload, outline the wall, one window and the door, check the frame's corners are on the wall's corners, and
   type the tape-measured width and height.
4. Compare in "What we measured": the window area against width x height from your tape.

| | Tape measure | App | Difference |
|---|---|---|---|
| Wall area | | | |
| Window area | | | |
| Door area | | | |

**You should see** the window and door areas within the "about 6% either way" the app shows (with typed width and height). If you
type a wrong height, or use the standard-door ruler on a door that is not standard, expect a larger error: the ± covers the
method, not a wrong number you typed. Send me the table, especially if the difference is larger than the ±.

---

## 6. Materials and designs (PS 5.3, PS 2B)

### 6.1 Apply materials to parts  `[ ]`
**Do** step 5. The photo shows your parts; click the wall and choose a **paint** and a **colour**. Click another part (the lower
part, a railing, a pillar) and give it stone cladding, tiles, texture finish, a metal or glass railing, or panels.
**You should see** the part tinted on the photo, and a "What to buy" card.

### 6.2 Advice on the choices  `[ ]`  *(PS 2B: "which material suits their structure")*
**Do** with the climate set to "Near the sea" and 3 storeys (step 1), choose a mild-steel railing, an aluminium composite panel,
and heavy stone cladding.
**You should see** short plain warnings ("Mild steel rusts near the sea... stainless steel is the better choice", "needs a
fire-rated core", "heavy: make sure the wall can carry it"), and suggestions for better choices on each part. The picker lists
materials best-suited first and says why.

### 6.3 Several designs  `[ ]`  *(PS 5.3: "previewing multiple combinations, switching between designs")*
**Do** **Copy this design**, rename it, change two materials. Switch with the **Design in use** list at the top.
**You should see** two designs, each with its own materials, preview and cost.

---

## 7. The redesigned picture (PS 5.4)

### 7.1 Make the preview  `[ ]`
**Do** step 6, press **Make preview**.
**You should see** your own photo with the new materials on the outlined parts. Windows, doors, trees and cars are not painted.
The building's shape is unchanged.

### 7.2 Compare with the original  `[ ]`
**Do** drag the slider; switch to **Side by side**; change **Light comes from**.
**You should see** the original and the new one in the same frame. Judge honestly: does the paint look like paint on *this*
wall, with its shading and its marks kept? Does the stone or tile look believable? Tell me what looks wrong; this is the part
where "realistic" is a matter of your eye.

### 7.3 Out of date  `[ ]`
**Do** change a colour in step 5, then look at steps 6 and 7.
**You should see** "Preview needs updating" / "Out of date". **Update preview** makes a fresh one.

---

## 8. Quantities, costs and the report (PS 5.6, 5.7, 5.8)

### 8.1 Quantities  `[ ]`
**Do** step 5 "What to buy", and the lines on step 7.
**You should see** for paint: litres and packs (for example "2 x 4 L + 1 x 1 L = 9 L"), including the waste. Tiles in whole
boxes, cladding in square metres, railings in running length. **How this was worked out** shows the sum.
Check one by hand: wall area x coats / coverage per litre x (1 + waste).

### 8.2 The estimate  `[ ]`
**Do** step 7, **Work out the estimate**.
**You should see** the most likely total, a **low to high** range, "Advisory estimate, not a quotation", a split by category
(material, labour per category, extras, GST), a **cost per sq ft**, and a line for every material you can open to see its formula.

### 8.3 Change a rate  `[ ]`  *(PS 5.7: "modify material rates, view recalculated costs")*
**Do** in **Rates you can change**, change the paint price per litre. Wait a moment.
**You should see** the total change and the line say "Your own rate". **Reset** puts the catalogue rate back.

### 8.4 Compare designs  `[ ]`
**Do** scroll to **Compare designs**.
**You should see** both designs side by side by category, the cheapest marked.

### 8.5 The report  `[ ]`
**Do** step 8, **Make a report**, then **Download PDF** and open it.
**You should see** a PDF with: your original photo, the redesigned picture, numbered parts, measurements with their ±, the
materials chosen, the quantities, the cost breakdown, the rates used (which are yours, which are sample), the assumptions, the
advice notes ("Notes on your choices"), and a blank notes page. Read it as a contractor would: could you discuss a job from it?
A second report keeps the first in the list.

---

## 9. The rest of the problem statement

### 9.1 Re-editing and saving (PS 6)  `[ ]`
**Do** close the browser, open the app again, sign in, open the project; change something in an early step.
**You should see** all your work as you left it. Later steps say they are out of date instead of silently showing old numbers.

### 9.2 More than one user (PS 6)  `[ ]`
**Do** in a second browser, register another account and make a project. Try to open the first account's project by pasting
its address.
**You should see** the second account has its own empty list and cannot see or open the first one's projects.

### 9.3 The AI limits (administrator only)  `[ ]`
**Do** open **Settings** and lower the daily limit for photo checks.
**You should see** it save ("Saved. Changes apply within 30 seconds"), and photos over the limit become "Automatic check
delayed" with **Check again** available later. Someone who is not an administrator sees "Administrators only" instead.

### 9.4 Usable by non-technical people (PS 6)  `[ ]`
**Do** ask someone who has never seen it to make a preview and an estimate of their own house with no help from you. Watch,
do not explain.
**You should see** where they hesitate: that is where the wording or layout is wrong. Note it.

### 9.5 On a phone  `[ ]`
**Do** open the app on a phone; upload a photo taken with the phone's camera ("Take a photo"), outline a part with your finger,
and go through to the preview.
**You should see** no sideways scrolling, the steps usable with a thumb, and outlining with touch working (pinch to zoom, drag
handles, press and hold a handle to remove it).

### 9.6 Speed (PS 6)  `[ ]`
**You should see** upload, preview and report each finish in well under a minute on your computer. Note any that take longer.

### 9.7 Rough handling  `[ ]`
**Do** try: an empty project name; a very long name; a name with strange characters; two tabs open on one project and saving in
both; pressing the browser Back button in the middle of drawing; losing the connection (switch off Wi-Fi) and saving.
**You should see** a clear message each time and no lost work or blank white page. The app should say what to do, never show
a code or a technical error.

---

## 10. Problem statement checklist

| Problem statement | Where tested | Built? |
|---|---|---|
| 5.1 Upload exterior photos; reject poor input; guide the user | 2.3, 2.4, 2.5 | Yes. Rejecting non-house photos needs the real check (1.2) |
| 5.2 Identify walls, windows, balconies, pillars, parapets, gates, roof edges; review and adjust | 3.1 to 3.4 | **Mostly**: "Find the parts for me" suggests walls, windows, doors (and sometimes balconies and pillars); parapets, gates and roof edges are still drawn by hand; always reviewed and corrected by you |
| 5.3 Material catalogue; different materials on different parts; several designs | 6.1 to 6.3 | Yes (sample catalogue) |
| 5.4 Redesigned view of the user's own house; original structure kept; compare | 7.1 to 7.3 | Yes, drawn by code (not generated by an AI image model) |
| 5.5 Area estimation | 4.1 to 4.4, part 5 | Yes, with ± bands; accuracy checked on one US house so far |
| 5.6 Quantities, waste, coverage | 8.1 | Yes |
| 5.7 Cost: material, labour, category totals, grand total; edit rates | 8.2 to 8.4 | Yes, with sample rates and GST |
| 5.8 Downloadable report | 8.5 | Yes (PDF) |
| 6 Non-technical users, reasonable speed, re-editing, several users | 9.1, 9.2, 9.4 to 9.6 | Yes; not load-tested |
| 7 Residential low-rise, exterior only, advisory estimates | 2.4, 8.2 | Yes |
| 8 No drawings, no special equipment, photos as the main input | part 5 | Yes: a tape is only needed to check it |
| 9 Architecture, workflow, prototype, how estimation works, limitations | `docs/architecture.md`, `docs/user-workflow.md`, `docs/estimation-method.md` | Written; `docs/limitations.md` is still to write |

---

## 11. What to send back

For each test, tick it or write what happened. For anything that went wrong, send me:

- the test number and what you did,
- what you expected and what you saw (a screenshot helps),
- the time, so I can find it in the logs (`make logs` shows them).

Also send: the accuracy table from part 5, your honest verdict on the preview (7.2), and the places where your
non-technical tester hesitated (9.4). When you are satisfied, the next step is the Mac hosting set-up (docker compose
files and a setup guide), which has not been started.

## 12. If something goes wrong

| Problem | Try |
|---|---|
| The page does not open | `docker compose ps` should list `web`, `api`, `worker`, `db`, `s3` as running; `make up` again |
| A photo stays "being checked" | `docker compose restart worker`, then **Check again** |
| "Outline with help" is unavailable | `make segmenter`, wait for it to finish starting |
| "Automatic check delayed" | The daily limit or the 20-second spacing: wait and press **Check again** |
| A preview or report never finishes | `docker compose logs worker`; then `docker compose restart worker` |
| You want a clean start | `docker compose down -v` (this deletes all accounts, projects and photos), then `make up` |

An optional extra: `infra/rehearse.sh up` starts the same application the way it would run on a server (behind Caddy, at
http://localhost:8088, with its own empty data). It is useful if you want to be sure that version behaves like the one above.
