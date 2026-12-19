# Guide: test the whole flow

Rennovate turns one photo of a house exterior into a cost estimate. You outline the parts on the photo (wall, windows, doors). The app measures their areas, lets you choose materials, shows a preview on your own photo, works out a cost, and makes a PDF report.
Every number it shows is advisory. It is a planning aid, not a survey and not a quotation. A contractor must measure and quote before any work.
This guide walks you through all eight steps, explains every page and every part of the screen, and lists what to do when something looks wrong.
Follow the steps in order the first time. A step does not open until the one before it is complete.

> Tip: the fastest first test is a sample photo from the **Sample photos** page (`/help/photos`). Photo 1 (the two-storey house, straight on) or photo 2 (the bungalow) go through the whole flow with the fewest corrections.

## Before you start

**What you need**

- One photo of the outside of a house. The **Sample photos** page has six you can download and use.
- A computer or a phone. The same app works on both. On a phone you can also take a new photo with the camera.
- An account. Create one on the register page (see "The pages" below), or sign in if you already have one.

**What a good photo looks like** (the same advice is shown on the Upload step)

- Taken in daylight, with the sun behind you.
- Standing straight on, facing the wall squarely, not from a corner.
- The whole house in the picture, from the roof down to the ground.
- No trees, cars or people hiding the wall.
- Phone held upright and level.
- JPEG, PNG, WebP or HEIC. At least 640 x 480 pixels (larger is better). A project holds at most 24 photos.

**The three Read me pages**

The top bar links to three pages that explain the app. You can open them at any time while you test.

| Page | Address | What it is for |
| --- | --- | --- |
| **Guide** | `/help` | This page: how to test the flow, what each page and component does. |
| **Sample photos** | `/help/photos` | Six house photos to download and try, with what to expect from each. |
| **Limitations** | `/help/limitations` | The models the app uses and what it cannot do. |

## Test the flow in 8 steps

Open **Your projects**, press **New project**, type a name such as "Test house", and press **Create project**. Click the project card to open its workspace. The eight steps are listed on the left (on a phone: as numbered dots at the bottom).

Every step has **Back** and **Next: ...** buttons at the bottom. If **Next** is greyed out, a line above it starts with **To go on:** and says what is missing.

### Step 1. Project details

**Do**

1. Check **Project name** (you can rename the project here).
2. Choose **Number of storeys** (1 to 4). The sample photos say how many storeys each house has.
3. Choose **Climate** (**Not chosen**, **Near the sea**, **Heavy rain**, **Hot and dry**, **Cold**). It sharpens the material advice in step 5.
4. Choose **Wall condition today**: **New plaster, not painted yet**, **Painted, in good condition**, **Painted, peeling** or **Bare brick (needs plastering first)**.
5. Under **Display units** pick **Square feet** or **Square metres** (the other unit is always shown beside it).
6. Under **Costs**, leave the usual values or change **Contingency**, **GST on materials**, **GST on labour** (each 0 to 50 percent) and **Scaffolding** (**Not needed**, **By area** or **Fixed amount**, with a rate in rupees when you choose one).
7. Press **Save**. Press **Discard changes** if you want to undo typing that is not saved yet.

**You should see**

- **All changes saved** next to the buttons (in the project header on the other steps).
- If you leave a field wrong (for example a percentage above 50), a red message under it after you press **Save**: "Enter a number from 0 to 50."

**Why it matters / what to check**

- The storeys decide when a wall is flagged as too tall (step 4), and how scaffolding is charged.
- The wall condition decides the preparation work in the estimate. **Bare brick** adds a note that plastering is not included.
- The costs become part of the estimate in step 7.

**If it does not let you go on**

- Step 1 is always complete, so **Next: Upload photos** is always available. Unsaved typing is not lost when you move on, but press **Save** first so the estimate uses it.

### Step 2. Upload photos

**Do**

1. Under **Which side of the house is in the photo?** pick **Front**, **Left**, **Right**, **Back** or **Not sure**. This applies to the photos you add next.
2. Press **Choose photos** (or drag files onto the dashed box). You can add several at once. On a phone, **Take a photo** opens the camera.
3. Wait a few seconds for the automatic photo check. Each photo card shows a badge while it works (**Checking...**).
4. On each photo card, check **Which side is this?** and change it if needed.
5. To remove a photo, press **Remove**, then **Remove photo** in the dialog (or **Keep it** to cancel).

**You should see**

- An upload bar (**Uploading... n%**), then a photo card with the file name, a thumbnail and one of these badges:
  - **Looks good**: usable, no notes.
  - **Usable, with notes**: usable; the notes explain (for example "The photo is blurry", "Part of the house is outside the photo and will not be counted").
  - **Can't be used**: refused, with the reason and what to do (for example "Use a photo of the outside of the house.").
  - **Automatic check delayed**: the automatic check could not run. A **Check again** button appears.
- A summary like "2 usable photos" with small badges (**Front**, **Left**, **Right**, **Back**) showing which sides are covered, and a note about the sides that have no photo.

**Why it matters / what to check**

- Everything after this works on a usable photo. One photo of the front is enough to start.
- The check looks at sharpness, brightness, size and whether it is a real exterior photo of a house. Photos are shrunk to 2048 pixels on the long side, and location data is stripped.
- If you get no photo of a side, you can say later (step 4) to treat it as the same as the front or to leave it out.

**If it does not let you go on**

- **Next: Outline the parts** stays greyed out until at least one photo is **Looks good** or **Usable, with notes**. While a photo is **Checking...**, the line says "To go on: wait for the photo check to finish." If every photo is **Can't be used**, it says "To go on: add a photo that can be used." With no photos: "To go on: add at least one photo of the house."
- A photo showing **Automatic check delayed** still counts: you can carry on with it and press **Check again** later (the check is only a safety net).

### Step 3. Outline the parts

**Do**

1. If the photo list has several photos, pick one in the row of small photos above the photo.
2. Optional shortcut: press **Find the parts for me** and wait about 20 seconds. The app suggests the wall, windows, doors, gates, balconies, pillars and columns, railings, roof edges and parapets as dashed outlines (railings and roof edges as open dashed lines) on the photo and lists them in that order, each group with its count. Tick the ones that are right and press **Add the ticked parts**. Press **Not now** to put the suggestions away.
3. Or draw by hand: press **Wall**, **Window** or **Door** under **What do you want to outline?**, or one of the smaller buttons under them (**Balcony**, **Pillar or column**, **Gate**, **Railing**, **Roof edge**, **Parapet**), then click around the part on the photo. For a **Railing** or a **Roof edge**, click along the line instead. Double-click or press Enter to finish (or press **Finish outline**). **More parts** folds out **Part of a wall**, **Compound wall** and **Tree, car or pole in front**, with a line saying what each is for.
4. Optional help: press **Outline with help**, then click on the part (or choose **Draw a box around it** and click two opposite corners). A suggested outline appears; press **Use this outline** or **Start again**.
5. Fine-tune: drag the white dots to move a corner. Click a small circle on a side to add a dot. Double-click a dot (press and hold on a phone) to remove it. Press **Undo** for mistakes.
6. Click an outline to open its card. Use **What is it?** to change its kind, **Delete outline** to remove it, and **More options** for the rest.
7. Press **Save** in the toolbar above the photo.

**You should see**

- The **What to do** checklist: "1. Trace the whole wall (needed)", "2. Trace each window and door (optional, they are taken off the wall)", "3. Press Save, then Next", with a count line "Walls 1, Windows 4, Doors 1" (balconies, pillars, gates, railings, roof edges and parapets are added to it when you have outlined some, for example "Walls 1, Windows 4, Doors 1, Gates 1, Railings 1").
- After saving a wall: "Your wall is saved. You are ready to go on: press Next." and **All changes saved** beside the Save button.
- Under the photo: "Choose a part, then click around it on the photo. Drag the white dots to fine-tune a shape." After **Find the parts for me**: "The dashed outlines are suggestions. Nothing is added until you press Add the ticked parts."

**Why it matters / what to check**

- Outline the wall first, then the windows and doors on it. Windows and doors are taken off the wall area.
- Check suggested outlines carefully. The wall guess often includes the roof or the porch. Drag the corners so the wall covers only the wall.
- A part marked **check this one** next to a suggestion is one the finder is less sure about; it starts unticked. The wall is always ticked to start.
- **Tree, car or pole in front** hides the wall; it is kept in front, so the new colour goes behind it.

**If it does not let you go on**

- **Next: Measure** stays greyed out until at least one **wall** outline is saved ("To go on: outline at least one wall on a photo, then press Save."). If you have unsaved changes it says "You have changes that are not saved yet. Press Save first."
- With no usable photo this step is itself locked: "Add a photo first".

### Step 4. Measure

**Do**

1. Look at the photo: a frame with four dots sits on each wall. Drag the four dots to the four real corners of the wall, where it meets the ground and the roof line. If a notice says **Check the four corners**, press **The corners look right** once they are placed correctly.
2. Under **How big is the wall?** type the real **Width** and **Height** of the wall (in the unit you chose in step 1).
3. If you do not know the size, open **I do not know the size** and pick one:
   - **Use my door as the ruler**: needs a door outlined on this wall; it assumes a door of about 3 ft x 7 ft (0.91 m x 2.13 m). A rough guess.
   - **Mark a length I know**: click two points on the photo along a length you know (a door or window you measured), then type its real length. A wall seen from a steep angle needs two lengths: **Mark a length across** and **Mark a length up**.
   - **Type the width and height instead** goes back to typing.
4. Press **Save** in the toolbar above the photo.
5. If only some sides have photos, a paragraph says "Only the front is measured, so the estimate covers just that." Press **Treat the other sides as the same as the front** or **Leave the other sides out**.
6. For finer control open **More options**: **Which side of the house is this wall?**, **Add another wall**, **Delete this wall frame**, and **Each side of the house** (per side: **Measure from its photo**, **Same as another side**, **I will type its size**, **Leave it out**).

**You should see**

- **What we measured** with a row for **Walls**, **Windows** and **Doors** (each with a count, the area in your unit, the other unit, and "about n% either way"). "Windows and doors are taken off the walls." When you outlined them, more rows follow: **Gates**, **Balconies**, **Pillars**, **Railings**, **Roof edges** and **Parapets**. A railing and a roof edge show how long they run first, then the surface to cover (length times height). A line under the rows says what each figure means.
- If something looks off, a notice with up to three bullets, for example "A wall looks too tall for the storeys".

**Why it matters / what to check**

- All areas, quantities and costs come from this size. A wrong size makes everything wrong.
- Check the window and door areas against what you know of the house.
- The percentage range is for the method, not for a size you typed wrongly.

**If it does not let you go on**

- **Next: Choose materials** stays greyed out until each wall has a size and the changes are saved. It says things like "To go on: type the width and height of each wall." or "To go on: say which side of the house each wall is on."
- The step itself is locked if no wall is outlined: "Outline the walls first".
- A warning such as "A wall size looks unusual: please check it" is marked on the step but does not stop you.

### Step 5. Choose materials

> A **design** is one set of material choices for the house. The first one, **Design 1**, is made for you when you open this step. Copy it to try another and compare what they cost.

**Do**

1. Under **Parts of the house**, find a part (for example "Front: Wall 1") and press **Choose**. Or click the part on the photo.
2. In the picker, optionally filter by kind (**All**, **Paint**, **Texture finish**, **Stone cladding**, **Tiles**, **Panels**, ...). Pick a material.
3. Pick a **Colour** (or **Other** for any colour), choose **Coats** for paint or **Tile size** for tiles.
4. Tick **Use this for all n walls** if you want the same on every part of the same kind.
5. Press **Use this material**. Press **Take the material off** to clear a part. Press **Close** to leave without changing.
6. Optional: use the design tabs to make **New design**, **Copy this design**, **Rename** or **Delete this design**, so you can compare options.

**You should see**

- The photo with coloured parts (a chosen material) and dashed parts (no material yet). Point at a part to see its name.
- In each row: the size, the chosen material, a verdict badge (**Good choice**, **Fine, with care**, **Think twice**), and suggestions ("Suggested for this part", "Other good options").
- **What to buy**: a table of **Material**, **You need**, **Buy**, with the total packs. **How this was worked out** opens the arithmetic.
- A notice like "2 things to check in this design", or "No concerns about the materials you chose".

**Why it matters / what to check**

- The advice is general, from simple rules (climate and storeys), not a survey. It says so on screen.
- Look at **Keep in mind** and warnings before you choose (for example heavy materials on a balcony).
- The list of what to buy rounds up packs once for the whole house and includes the usual waste.

**If it does not let you go on**

- **Next: Preview** stays greyed out until at least one part of the design in use has a material ("To go on: choose a material for at least one part.").
- The step itself is locked if no wall is measured: "Measure a wall first".

### Step 6. Preview

**Do**

1. Check **Design in use** (here, and the switcher in the header) shows the design you want.
2. Choose **Light comes from**: **The left** or **The right**.
3. Choose how to compare: **Slide** (drag the handle across the photo) or **Side by side**.
4. Press **Make preview** and wait about 15 to 30 seconds.
5. If you have several photos, pick one under **Photos**.

**You should see**

- While it works: **Making the preview...** and "Drawing the new materials on your photo...".
- Your photo with the new materials drawn on it, labelled **Your photo** and **Preview**. A badge shows **Ready**, **Making it**, **Failed**, **Needs updating**, **No materials yet** or **Not made yet**.

**Why it matters / what to check**

- It is a preview, not a photograph: the real colours and finish will differ a little.
- Check that the colour sits on the right parts. If paint appears on the roof or a window, go back to step 3 and fix the outline.
- Look at **Things to know about this preview** for warnings.

**If it does not let you go on**

- **Next: Estimate** stays greyed out until a preview has been made ("To go on: press Make preview."). The step itself is locked until a material is chosen ("Choose a material first").
- If you change materials later, the preview is **Out of date**: press **Update preview**. An out-of-date preview does not lock the steps after it.

### Step 7. Estimate

**Do**

1. Press **Work out the estimate** and wait a few seconds.
2. Read the top card and the cards under it (see "The parts of the screen").
3. Optional: under **Rates you can change**, type your own **Price**, **Labour** or **Waste** for a material. The estimate updates when you stop typing. Press **Reset** to go back to the catalogue rates.
4. If you have more than one design, look at **Compare designs**.
5. If the estimate says **Out of date**, press **Update estimate**.

**You should see**

- A warning that this is an "Advisory estimate, not a quotation."
- **Most likely total** with **Low**, **High** and **Cost per sq ft** (or **Cost per m²**).
- **Where the money goes**, **How the total adds up**, **What this estimate assumes**, and **The cost line by line**.

**Why it matters / what to check**

- **What this estimate assumes** lists what the figure takes for granted. Amber notices (for example "Some rates are sample values, not real prices.") can make the number wrong, and each has a button to fix it.
- Open a cost line to see how its amount was worked out and where its price came from (**Your own rate**, **Catalogue rate** or **Sample value**).

**If it does not let you go on**

- **Next: Report** stays greyed out until an estimate exists. The step itself is locked until a preview exists ("Finish step 6 first").
- A step is locked in the same way whenever an earlier step is not complete.

### Step 8. Report

**Do**

1. Read **What is in the report** to see what the PDF holds.
2. Press **Make a report** and wait about half a minute (it can take a minute, because out-of-date previews and estimates are refreshed first). You can leave the page.
3. When the row under **Your reports** says **Ready**, press **Download PDF**.

**You should see**

- **Before it is made**: **Preview** and **Estimate** each marked **Up to date**, **Will be refreshed**, **Will be made** or **Will be worked out**.
- While it works: **Making the report...**. In the table, the status goes **Waiting to start**, **Making it**, then **Ready**. Older reports stay in the list.
- The PDF opens in a new tab.

**Why it matters / what to check**

- Open the PDF and compare it with the screens: parts, measurements, what to buy, cost, rates used, assumptions. The last page is blank for a contractor.
- A new report never replaces an old one, so you can compare designs and versions.

**If it does not let you go on**

- This is the last step, so the button at the bottom reads **Done: back to your projects**. The step is locked until a material is chosen and the steps before it are complete ("Finish step 7 first" when the estimate is missing).
- If the row stays at **Waiting to start**, see the table "Things that can look wrong".

## The pages

| Page | Address | Who can open it |
| --- | --- | --- |
| Login | `/login` | Anyone |
| Register | `/register` | Anyone |
| Your projects | `/` | Signed-in users |
| Project workspace | `/projects/<id>` | Signed-in users (own projects) |
| Settings | `/settings` | Administrators only |
| Guide | `/help` | Linked from the top bar |
| Sample photos | `/help/photos` | Linked from the top bar |
| Limitations | `/help/limitations` | Linked from the top bar |
| Page not found | any other address | Anyone |

Any address that needs an account sends you to Login first, then back to where you were going.

### Login

- **For:** signing in to an existing account.
- **On it:** **E-mail**, **Password** (with a **Show** / **Hide** button), the **Sign in** button, and a link **Create an account**. A wrong e-mail or password shows "The e-mail or password is not correct." With too many tries: "Too many attempts. Wait a minute and try again."
- **Get there:** `/login`, or you are sent here when you open any page without being signed in.

### Register

- **For:** making a new account.
- **On it:** **Your name**, **E-mail**, **Password** (hint: "At least 8 characters."), the **Create account** button and a link **Sign in**. A used e-mail shows "An account with this e-mail already exists."
- **Get there:** `/register`, or **Create an account** on the login page. After it works you are signed in and taken to **Your projects**.

### Your projects (dashboard)

- **For:** seeing, creating and managing your projects.
- **On it:**
  - A welcome line ("Welcome back, <first name>.") and a **New project** button. With no projects yet, an inline name box with **Create project**, plus a three-step "How it works" strip (Add photos, Outline and measure, Pick materials).
  - **New project** dialog: **New project name** ("For example, Our house", up to 120 characters), **Cancel**, **Create project**.
  - One card per project: a thumbnail (the front photo when there is one), the name (click it to open), "Edited <date>", a progress bar with "n of 8 steps done", and a headline badge (**Just started**, **Photos added**, **Outlined**, **Measured**, **Materials chosen**, **Estimate ready**, **Report ready**, or a warning such as **Estimate out of date**, **Preview out of date**, **Check the measurements**, **Photo needs a look**).
  - The card's three-dot menu: **Rename** (dialog with **Save**), **Duplicate** (makes a copy), **Delete**.
  - **Delete** asks first: "Delete "<name>"?" with **Yes, delete** and **Keep it**. It removes the photos, outlines, designs and estimates and cannot be undone.
  - The top bar's account menu (see "Everywhere" below).
- **Get there:** `/`, the **Rennovate** logo, or **Projects** in the top bar.

### The project workspace

- **For:** doing the eight steps on one project.
- **On it:** the project header, the step list, the step itself, and the **Back** / **Next** footer. Each step is described in "Test the flow in 8 steps" and in "The parts of the screen".
- **Get there:** click a project card. The step is in the address (`?step=...`) and the design in use is too (`?design=...`), so a reload keeps your place. A step that is locked sends you back to the step that holds it up. A project that does not exist shows **Project not found** with **Back to your projects**.

### Settings (administrators only)

- **For:** limits and rules for the whole app. They apply to every user. Saved changes take effect within 30 seconds.
- **On it:** two cards and a bar with **Save settings**.
  - **AI checks** (the automatic photo check and the other AI helpers):
    - **AI features are switched on**: switch off to stop every automatic check for everyone. People can still draw, measure and preview by hand.
    - **Daily AI budget, all users (US dollars)**: the day's spending limit across everyone (the default is 5 unless an administrator changed it). The count restarts at midnight UTC. Free local models cost nothing, so they never use this up.
    - **AI calls per user per day**: how many automatic checks one person can use in a day (default 50).
    - **AI jobs one user can run at the same time**: keeps one person from filling the queue (default 2).
  - **Photo rules**:
    - **Refuse buildings the check cannot call a house (temple, school, factory)**: switch off if the check turns away real houses it cannot name.
  - The bar shows **No changes to save**, **Not saved yet**, **Saving...** or "Saved. Changes apply within 30 seconds."
  - Numbers must be 0 or more, and whole numbers for the two counts. The server also caps them (budget up to 100000, calls per day up to 100000, jobs at the same time up to 50).
- **Get there:** the account menu (your name, top right) then **Settings**. Other accounts see **Administrators only** with **Back to your projects**. The owner makes an account an administrator on the server (the `ADMIN_EMAILS` setting or the command line tool).

### The three Read me pages

- **Guide** (`/help`): this document.
- **Sample photos** (`/help/photos`): six house photos with a level (Easy, Medium, Hard), what to try with each, what to expect, and a download for each.
- **Limitations** (`/help/limitations`): which models the app uses and what it cannot do.
- **Get there:** the links in the top bar, or type the address.

## The parts of the screen (components)

The file names are relative to `frontend/src/`.

### Everywhere

- **Top bar** (`App.tsx`, `TopBar`): the **Rennovate** logo (back to your projects), **Projects**, the **Read me** link, and the account menu. On a project it lines up with the wide workspace. A hidden "Skip to the main content" link is for keyboard users.
- **Account menu** (`App.tsx`, `AccountMenu`, `ui/Menu.tsx`): your initial and name. It opens **Settings** (administrators only) and **Sign out**.
- **Toasts** (`components/ToastHost.tsx`, `store/uiStore.ts`, `lib/toastError.ts`): small messages at the bottom. Good news goes away after six seconds. A problem stays until you press **Dismiss notification**. Their wording comes from `i18n/errors.ts`.
- **The save indicator** (`workspace/SaveStateIndicator.tsx`, `ui/SaveState.tsx`, `store/saveStateStore.ts`, `workspace/useSaveState.ts`): top right of the project header (on the Outline and Measure steps the same words sit beside the **Save** button instead). It says **All changes saved**, **Saving...**, **Not saved yet**, **Needs updating** or **Couldn't save**. Some steps replace the words (for example **Estimate needs updating**, **Making the report...**).
- **Notices** (`ui/Notice.tsx`): coloured boxes with a title, a sentence and sometimes a button. Blue is information, green is good, amber asks you to check, red is a problem.
- **Step notice** (`workspace/StepNotice.tsx`): "This step is not ready yet", shown over a locked step, with a button to the step that fixes it.
- **Confirmation dialogs** (`ui/ConfirmDialog.tsx`, `ui/Dialog.tsx`): ask before anything is lost: deleting a project (**Yes, delete** / **Keep it**), removing a photo (**Remove photo** / **Keep it**), deleting a design (**Delete design**).

### The project workspace frame

- **Project header** (`workspace/WorkspaceHeader.tsx`): a back arrow (**Back to all projects**), the project name, then three facts and the save indicator.
  - **Design in use**: a drop-down of the project's designs (appears once a design exists). The steps from 5 to 8 follow it.
  - **Area**: the measured wall area in your unit, with the other unit under it, or a dash and **Not measured yet**.
  - **Estimate**: the most likely total with "low to high" under it, a **Estimate out of date** badge when it is behind, or a dash and **Not worked out yet**. On a phone only the numbers show, not the small hints.
- **Step list** (`workspace/StepRail.tsx`, `workspace/StepStatusIcon.tsx`, `workspace/steps.ts`): on a wide screen (1024 px and more), the left list of eight numbered steps in three groups (**Set up**, **Measure**, **Design**). Icons: a check is done, an empty ring is open, a warning triangle needs attention (with a line of amber words), a padlock is locked (with the reason, and the button is greyed). The current step is highlighted.
- **Step rules** (`workspace/stepStatus.ts`): decides each step's icon and what is missing. It is the source of the **To go on:** lines.
- **Footer** (`workspace/WorkspaceFooter.tsx`): **Back** on the left and **Next: <step name>** on the right, on every step. Above them a hint line, for example **To go on: choose a material for at least one part.** (amber) or "Your walls are measured. Press Next." (grey). The last step shows **Done: back to your projects** instead.
- **Phone version** (`workspace/WorkspaceFooter.tsx` with `compact`): under 1024 px the step list becomes a bar fixed to the bottom with eight numbered dots (a check when done, a triangle when it needs attention, a lock when locked) and the line "Step n of 8: <name>". **Back** and **Next** sit under the dots. Toasts move up so they are not hidden.
- **Step title block** (`pages/ProjectPage.tsx`): "Step n of 8", the step name and a one-line summary.
- **Split layout** (`workspace/SplitWorkspace.tsx`): steps 3 to 6 show the photo on the left and the controls on the right (on a phone: photo on top, controls below).

### Step 1. Project details (`workspace/DetailsStep.tsx`, `workspace/detailsForm.ts`)

- **Building** card: **Project name**, **Number of storeys**, **Climate** (with a one-line explanation of the chosen climate; the names come from `lib/guidance.ts`).
- **Wall condition** card: **Wall condition today**.
- **Display units** card: a two-way switch **Show areas in** (**Square feet** / **Square metres**).
- **Costs** card: **Contingency**, **GST on materials**, **GST on labour**, **Scaffolding** (**Not needed** / **By area** / **Fixed amount**) and the matching rate field ("Scaffolding rate per square foot", "per square metre", or "Scaffolding amount per storey and side").
- **Save**, **Discard changes** and the green "Saved. Changes apply within 30 seconds." line.

### Step 2. Upload photos (`components/UploadStep.tsx`)

- **Side chooser** (`components/upload/DropZone.tsx`): **Which side of the house is in the photo?** with **Front**, **Left**, **Right**, **Back**, **Not sure**.
- **Drop zone** (`components/upload/DropZone.tsx`): the dashed box ("Add photos of your house"), **Choose photos**, and on touch screens **Take a photo**. Photos are made lighter before sending (`lib/prepareImage.ts`).
- **Tips** (`components/upload/PhotoTips.tsx`): the **What makes a good photo** card.
- **Photo cards** (`components/upload/PhotoCard.tsx`, `components/upload/uploadStatus.ts`): thumbnail, file name, the verdict badge (**Checking...**, **Looks good**, **Usable, with notes**, **Can't be used**, **Automatic check delayed**), one notice per reason (red for refusals, amber for notes), **Which side is this?** (with **Side not set** when empty), **Check again** (only when the check is delayed) and **Remove**.
- **Upload cards** (`components/upload/PhotoCard.tsx`, `UploadingCard`): a progress bar while sending, or the reason it failed with **Dismiss**.
- **Sides covered** summary (`components/UploadStep.tsx`): "n usable photos" and the four side badges.
- **Remove with confirmation** (`components/UploadStep.tsx`, `ui/ConfirmDialog.tsx`): "Remove this photo?" It also removes the outlines you drew on it and any materials chosen for them.

### Step 3. Outline the parts (`components/GeometryEditor.tsx`, shown in "regions" mode)

- **Checklist** (`components/outline/Checklist.tsx`): the **What to do** card with three lines and the counts "Walls n, Windows n, Doors n", plus Balconies, Pillars, Gates, Railings, Roof edges and Parapets when there are some (`countsLine` in `lib/outlineCounts.ts`).
- **Find the parts for me** card (`components/outline/FindPartsCard.tsx`, `hooks/useFindParts.ts`): one big button with "We look at your photo and suggest the parts we can see: walls, windows, doors, balconies, pillars, gates, railings, roof edges and parapets. You check them before they are used." It only appears when the outlining service can find parts. Its result replaces the button: **We found n parts** with groups (**Wall**, **Windows (n)**, **Doors (n)**, **Gates (n)**, **Balconies (n)**, **Pillars and columns (n)**, **Railings (n)**, **Roof edges (n)**, **Parapets (n)**), a tick box per part, a **check this one** badge for doubtful ones, then **Not now** and **Add the ticked parts**. Hover or focus a row to see which outline it is on the photo. After adding, a green line says how many were added and how many were left out because they were already outlined (`lib/foundParts.ts`).
- **Part buttons** (`components/outline/PartButtons.tsx`): **What do you want to outline?** with big **Wall**, **Window**, **Door** buttons, a second row of smaller buttons (**Balcony**, **Pillar or column**, **Gate**, **Railing**, **Roof edge**, **Parapet**) and a folded **More parts** list (Part of a wall, Compound wall, Tree, car or pole in front) (`components/MoreOptions.tsx`).
- **Draw card** (`components/outline/DrawCard.tsx`): while drawing, "Drawing: wall", how many points are placed, **Cancel** and **Finish outline**.
- **Assist card** (`components/outline/AssistCard.tsx`): **Outline with help**: **Click on the part** or **Draw a box around it**, a status line, a tick box **The next click marks what to leave out**, and **Cancel**, **Start again**, **Use this outline**.
- **Toolbar** (`components/outline/EditorToolbar.tsx`, `components/outline/ToolButton.tsx`): **Outline with help** (greyed with a reason when it cannot be used, for example "Not for railings or roof edges"), **Undo**, **More tools**, the **save state** (**All changes saved** or **Not saved yet**) and **Save**. **More tools** opens **Select and edit**, **Move the photo**, **Redo**, **Fit to screen**, and "Zoom with the scroll wheel or by pinching."
- **Photo switcher** (`components/outline/PhotoSwitcher.tsx`): small photos in a row, only when you have more than one.
- **Photo canvas** (`components/PhotoCanvas.tsx`): the photo with your outlines in colour and white corner dots to drag.
- **Selected outline card** (`components/RegionPanel.tsx`): **What is it?**, **Delete outline**, and **More options** (a few settings for the kind, such as **Cut it out of the wall area** for windows and doors, **Which wall is it on?**, **Bring forward**, **Send back**).
- **Outlines list** (`components/RegionPanel.tsx`): **Outlines on this photo** with a count. Pick one to change it. The eye button shows or hides a kind of part.
- **Tips** (`components/outline/OutlineTips.tsx`): **Tips for outlining**, folded away.

### Step 4. Measure (`components/GeometryEditor.tsx`, shown in "measure" mode)

- **Wall corners on the photo** (`components/PhotoCanvas.tsx`): the four dots of each wall frame. The line under the photo says "Wall corners: drag the four dots to the four corners of the wall, where it meets the ground and the roof line."
- **Check the four corners** notice (`components/GeometryEditor.tsx`, `lib/frames.ts`): shown when the corners were placed from the shape of a wall that also holds the roof or steps. The button **The corners look right** dismisses it.
- **Wall picker** (`components/measure/MeasurePanel.tsx`): **Walls in this photo**, only when there is more than one, each marked "needs a size" or "size given".
- **How big is the wall?** (`components/measure/SizeQuestion.tsx`, `lib/calibration.ts`): **Width** and **Height** boxes, then the folded **I do not know the size** with **Use my door as the ruler**, **Mark a length I know**, **Type the width and height instead**. A red notice "The size is not finished" says what is missing after a failed save.
- **What we measured** (`components/measure/MeasureResult.tsx`): **Walls**, **Windows**, **Doors**, rows for gates, balconies, pillars, railings, roof edges and parapets when present (`LengthRow` for the two line kinds), a line of other parts counted, and at most three warnings.
- **Other sides paragraph** (`components/measure/OtherSides.tsx`): when only some sides have photos, **Treat the other sides as the same as the front** and **Leave the other sides out**.
- **More options** (`components/measure/MeasurePanel.tsx`, `components/SidesPanel.tsx`): **Which side of the house is this wall?**, **Add another wall**, **Delete this wall frame**, and **Each side of the house** with the four ways to treat each side. For **I will type its size**, boxes for **Width**, **Height** and **Windows and doors (m²)**.

### Step 5. Choose materials (`components/MaterialsStep.tsx`)

- **Photo with coloured parts** (`components/materials/MaterialsPhoto.tsx`): chosen colours over the parts, dashed lines on parts with no material. A small label shows the part and its material when you point at it. A **Photo shown** switch appears when you have several photos.
- **Design tabs** (`components/materials/DesignBar.tsx`, `components/materials/useDesignActions.ts`): one tab per design, **New design**, **Copy this design**, **Rename** (with **Save name**), **Delete this design** (a project holds at most 10 designs).
- **Advice notice** (`components/materials/GuidanceSummary.tsx`, `lib/guidance.ts`): "Choose your climate for better advice" with **Choose your climate**; "n things to check in this design" with the worst first (**Think twice** / **Look after**) and **Show all n**; or "No concerns about the materials you chose".
- **Parts of the house** (`components/materials/PartsList.tsx`): each part with its size, the material and colour, a verdict badge (`components/materials/VerdictBadge.tsx`), **Choose** or **Change**, and suggestion cards.
- **Picker** (`components/materials/PartPicker.tsx`, `components/MaterialPicker.tsx`): **Choose for <part>**, **Kind of material** filters, material cards (best first, with "Lasts about n years"), **In its favour**, **Keep in mind**, **Looking after it**, **Colour**, **Coats**, **Tile size**, **Use this for all n ...**, **Use this material**, **Take the material off**, **Close**.
- **What to buy** (`components/materials/WhatToBuy.tsx`): the pack total, the **Material / You need / Buy** table, **Check before you buy** warnings and **How this was worked out**.

### Step 6. Preview (`components/PreviewStep.tsx`)

- **The slider** (`components/BeforeAfter.tsx`): your photo and the preview in one frame. Drag anywhere (or use the arrow keys) to see more of either.
- **Side by side** (`components/PreviewStep.tsx`): **Slide** or **Side by side**, under **Show the photo and the preview**.
- **Light comes from** (`components/PreviewStep.tsx`): **The left** or **The right**.
- **Make preview** (`components/PreviewStep.tsx`): the big button; **Update preview** when out of date.
- **Out-of-date notice** (`components/PreviewStep.tsx`): "The preview is out of date. Your materials changed after it was made. Update it to see the latest." The header also says **Preview needs updating**.
- **Photos** list and **Things to know about this preview** (`components/PreviewStep.tsx`).

### Step 7. Estimate (`components/EstimateStep.tsx`)

- **Summary** (`components/estimate/SummaryCard.tsx`): **Most likely total**, **Low**, **High**, **Cost per sq ft** / **Cost per m²**.
- **Where the money goes** (`components/estimate/BreakdownCards.tsx`, `CategoryBars`): a bar per kind of cost with its amount and share.
- **How the total adds up** (`components/estimate/BreakdownCards.tsx`, `TotalsCard`): **Materials**, **Labour**, **Preparation**, **Scaffolding**, **Subtotal**, **Extra for surprises**, **GST**, **Total**.
- **What this estimate assumes** (`components/estimate/AssumptionsSection.tsx`, `components/estimate/assumptions.ts`): notices with a fix button each.
- **The cost line by line** (`components/estimate/LinesCard.tsx`): a card per kind of cost; open a line for its formula, its range and when the rate was checked.
- **Rates you can change** (`components/estimate/RatesCard.tsx`): **Price**, **Labour**, **Waste** per material, with the catalogue figure as the grey hint, a **sample values** or **your rates** badge, and **Reset**.
- **Compare designs** (`components/estimate/CompareCard.tsx`): shown with two or more designs; the lowest total is marked **Lowest**.
- **Update estimate** button and the **Out of date** badge (`components/EstimateStep.tsx`).

### Step 8. Report (`components/ReportStep.tsx`)

- **What is in the report** (`components/report/ReportContents.tsx`): nine items, from "Photos and the preview" to "A blank page for the contractor".
- **Make a report** (`components/ReportStep.tsx`): the big button, the **Before it is made** list, and the progress box.
- **Your reports** (`components/report/ReportList.tsx`): the table of earlier reports (**Design**, **Made**, **Size**, **Status**) with **Download PDF** on each ready one. 

## Things that can look wrong, and what to do

| What you see | Why | What to do |
| --- | --- | --- |
| **Next** is greyed out | An earlier step is not complete. The line above it starts **To go on:**. | Do what that line says. The rules are in "Test the flow in 8 steps". |
| A photo says **Can't be used** | The check refused it: blurry, under 640 x 480 pixels, not a real exterior photo, a building that is not a house, or another reason shown on the card. | Read the red notice on the card and add a better photo (daylight, sharp, original size from the camera, not a screenshot or WhatsApp copy). |
| A photo says **Automatic check delayed** | The automatic check could not run (switched off, quota reached or service down). The photo can still be used. | Carry on, and press **Check again** later. If it keeps failing, ask the administrator to look at **AI checks** in Settings. |
| The **Find the parts for me** card is not on the screen | The outlining service is not available. | Draw by hand with **Wall**, **Window**, **Door**. If the button is greyed with "We are still checking this photo", wait a moment. |
| **Find the parts for me** puts the wall over the roof, or misses windows | It is a first guess. | Untick the wrong parts or drag the corners. The sample photos page tells you what each one gets wrong. |
| The wall corners are in the wrong place (step 4) | The corners were guessed from the wall outline, or you moved them. | Drag the four dots to the four real corners and press **The corners look right**, then **Save**. |
| "A wall looks too tall for the storeys" | The height is more than 6 m for each storey. | Check the height you typed and the **Number of storeys** in step 1. Press **Save** again after changing. |
| "A wall size looks unusual: please check it" | The width is outside 1 to 40 m or the height outside 1 to 25 m. | Check the numbers and the unit (feet or metres). |
| The preview paints the roof or a window | The wall outline holds the roof, or an opening is not outlined. | Go back to step 3, fix the wall outline, outline the window or door, **Save**, and press **Update preview**. |
| The preview says **Needs updating** or **Out of date** | Materials, outlines or measurements changed after it was made. | Press **Update preview**. |
| "Some rates are sample values, not real prices." | Some materials still use sample prices. | Press **Change the rates**, or fill in **Rates you can change**. |
| **Estimate out of date** | Something changed after the estimate was worked out. | Press **Update estimate**. |
| Nothing counted for a side: "Only the front is measured, so the estimate covers just that." | The other sides have no photo. | Press **Treat the other sides as the same as the front** or **Leave the other sides out**, or add photos. |
| **Couldn't save** or "This project changed in another window." | The project was changed somewhere else (another tab) or the network failed. | Reload the page and make the change again. |
| "Today's limit for automatic checks is reached." | The daily limit set in Settings is used up. | You can still draw, measure and preview by hand. Try again tomorrow, or ask the administrator. |
| The report stays at **Waiting to start** | The report is queued and the background worker has not picked it up. | Wait a minute. If it never starts, tell the owner that the worker may not be running. |
| "The PDF could not be built." | The report failed. | Press **Make a report** again. |
