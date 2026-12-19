# Frontend redesign plan

Status: plan written 2026-12-18. Owner request: "the frontend is not very good, make it how an
application should be". This is the plan every agent follows. Progress is recorded in
`docs/PROGRESS.md` (row "Frontend redesign").

## 1. What is wrong today (from the screenshots)

- The eight steps are a row of outlined buttons. There is no sense of where you are, what is done,
  what is blocked, or what to do next.
- The photo, which is the whole point, disappears on every step except the outline editor. Choosing a
  material, looking at a preview and reading an estimate all happen on a blank page with no house on it.
- No project summary: the user never sees the area, the design in use or the running total.
- Everything is a narrow left-aligned column of small text; most of the screen is empty, headings are
  barely bigger than body text, and every section looks the same.
- No design system: each screen invents its own buttons, cards, badges and spacing; empty, loading
  and error states are bare sentences; deleting a design uses the browser's `confirm` box.
- The dashboard is a plain list. There is no thumbnail, no progress, no "continue where you left off".

## 2. What "a proper application" means here

1. **An app shell**: a top bar (brand, projects, account), and inside a project a persistent workspace.
2. **A guided workspace**: a vertical step rail on desktop (a bottom step bar on a phone) with a status per
   step (not started, in progress, done, needs attention, locked and why), plus a clear primary action
   ("Next: Measure").
3. **The photo is always there** for steps 3 to 6 (outline, measure, materials, preview): photo on the
   left (about 60%), controls and results on the right, so every choice is made on the house.
4. **A running summary** in the workspace header: project name, design in use, total area, estimate total
   with range, and "saved / unsaved / out of date" state.
5. **Consistent components** with proper loading skeletons, empty states with a next action, errors with a
   fix, confirmation dialogs, toasts, keyboard and screen-reader support.
6. **Looks like one product**: one type scale, one spacing scale, one set of colours, real icons.

Non-goals: dark mode, i18n, animations beyond subtle transitions, a mobile app.

## 3. Owner rules that still apply

- **Solid colours only** (no gradients). **One even sans-serif font**: we bundle **Inter** (variable, SIL OFL)
  with `@fontsource-variable/inter` so it is the same on every device (this settles open issue 3; the PDF
  keeps DejaVu Sans).
- Square feet first, then m² (D1). Rupees with Indian grouping.
- Plain language for non-technical users; no raw codes on screen.
- Development-only app, one user: no performance work beyond not being sluggish.

## 4. Design system

### 4.1 Tokens (Tailwind 4 `@theme` in `src/index.css`)

| Token | Value | Use |
|---|---|---|
| `--font-sans` | Inter Variable, system fallbacks | everything |
| `canvas` | `#F6F5F2` | page background |
| `surface` | `#FFFFFF` | cards, panels |
| `line` | `#E3E1DB` | borders, dividers (we use borders, not shadows) |
| `ink` | `#1B1A17` | text (contrast 16:1 on canvas) |
| `ink-soft` | `#55524B` | secondary text (7:1) |
| `ink-faint` | `#7A766D` | hints on white only, never for essential text (4.6:1) |
| `brand` | `#2B59C3` | primary actions, links, current step (5.9:1 with white text) |
| `brand-strong` | `#1F44A0` | hover and pressed |
| `brand-tint` | `#E8EEFB` | selected rows, current step background |
| `ok` / `ok-tint` | `#15803D` / `#E6F4EA` | done, accepted |
| `warn` / `warn-tint` | `#9A5B00` / `#FFF4DB` | notes, out of date |
| `bad` / `bad-tint` | `#B42318` / `#FDE8E6` | errors, refusals, destructive |

The outline colours per part type (wall, window, door ...) stay as they are in `lib/geometry.ts`; they are
data colours, not brand colours.

Type scale (Inter): display 28/34 semibold (page titles), title 20/28 semibold (section), heading 16/24
semibold (card titles), body 15/24, small 13/20, label 13/18 medium (uppercase not used). Numbers use
`tabular-nums`. Spacing: 4 px grid; page padding 16 (phone) / 24 / 32; card padding 16 to 24; gaps 8, 12,
16, 24. Radius 8 (controls), 12 (cards). Focus ring: 2 px `brand` with 2 px offset on every interactive
element. Touch targets at least 44 px on a phone. Respect `prefers-reduced-motion`.

### 4.2 Components (`src/ui/`, each with a test)

`Button` (primary, secondary, ghost, danger; sizes; `loading`; icon slot), `IconButton`, `Card` (+ header, body,
footer), `Badge` (neutral, brand, ok, warn, bad), `Notice` (info, ok, warn, bad; with title, text, action),
`EmptyState` (icon, title, text, action), `Skeleton` and `Spinner`, `PageHeader` (title, description,
breadcrumbs, actions), `Field`, `Input`, `Textarea`, `Select`, `Checkbox`, `Switch`, `SegmentedControl`,
`Tabs`, `Dialog` and `ConfirmDialog` (focus trap, Escape, return focus), `Toast` (restyled `ToastHost`),
`Table` (responsive: becomes stacked rows under 640 px), `Stat` (label, value, hint), `KeyValueList`,
`Swatch`, `Stepper` (see 5.2). Icons: `lucide-react` (tree-shaken, MIT).

### 4.3 Patterns

- **Loading**: skeletons shaped like the content, never a lone "Loading…".
- **Empty**: icon, one sentence, one button that does the next thing.
- **Error**: what happened, how to fix it, a retry button; no codes.
- **Saved state**: one `SaveState` indicator (saved, saving, unsaved, out of date, failed) used everywhere.
- **Destructive actions**: `ConfirmDialog` naming what is lost; undo where cheap.
- **Warnings** (measurement doubts, heavy material, out-of-date estimate) are `Notice`s with a link to the
  place that fixes them.

## 5. Screens

### 5.1 App shell
Top bar 56 px: brand mark and "Rennovate", "Projects" link, spacer, account menu (name, Settings for admins,
Sign out). Page container max width 1280. Skip link, landmarks, page titles set per route.

### 5.2 Project workspace (`/projects/:id`)
- **Header strip** (sticky): back to Projects, project name (inline rename), design switcher (dropdown when
  a design is in play), `Stat`s: Area (sq ft), Estimate (total, range), `SaveState`.
- **Step rail** (left on desktop, 240 px): eight steps in three groups, **Set up** (Details, Photos), **Measure**
  (Outline, Measure), **Design** (Materials, Preview, Estimate, Report). Each step shows a status icon: done (check),
  current, needs attention (warning with the reason on hover/focus), locked (lock, with the reason: "Add a photo
  first"). Locking is guidance, not a hard wall: a locked step opens with a notice saying what is missing.
  On a phone the rail becomes a bottom bar with the current step name, a progress dots row and Back/Next.
- **Footer action**: "Next: <step>" primary button, "Back" secondary, always in the same place.
- Steps 3 to 6 use the **split workspace**: photo (with overlays) left, panel right; the photo switcher (side
  tags) sits above the photo.

### 5.3 Per step
1. **Details**: two-column form in cards (Building, Wall condition, Costs: GST, contingency, scaffolding), helper
   text, inline save with `SaveState`.
2. **Photos**: large drop zone, upload progress as cards with thumbnail, status badge (Checking, Looks good, Usable
   with notes, Can't be used), the reasons as `Notice`s with advice, side tag as `SegmentedControl`, "Check
   again" and "Remove" on the card. Guidance panel: "What makes a good photo" (daylight, straight on, whole
   house).
3. **Outline**: split workspace. Left: toolbar above the photo (Select, Move, Draw, Outline with help, Undo,
   Redo, Fit) as an icon toolbar with tooltips. Right: part list grouped by type with colour chips, selected
   part's settings, "Outline with help" panel as a stepper-less inline card. Keyboard hints in a collapsible
   "Tips".
4. **Measure**: split workspace. Right panel as tabs: Walls, Scale, Sides, Results. Totals as `Stat` grid (walls,
   windows, doors, openings) with ± chips; measurement warnings as `Notice`s on top.
5. **Materials**: split workspace with the photo showing the chosen colours as an overlay tint per part; right: parts
   list (swatch, name, area, material) and the picker as a side drawer/panel with material cards (swatch large,
   name, lifetime, price tag "sample"), filters by category, colour chips. "What to buy" becomes a card with
   a table and a totals line.
6. **Preview**: the before/after slider fills the left column; right: design switcher, light, view mode, Make/Update,
   progress and the out-of-date notice.
7. **Estimate**: top `Stat` row (Most likely, Low, High, per m²); a category breakdown as a horizontal bar list
   (solid colours); lines in expandable rows; rates in a table with inline editing and "sample" badges;
   assumptions as `Notice`s; comparison as a table with the cheapest highlighted. Fixed advisory banner.
8. **Report**: card with what is included (checklist), Make report, progress, list of earlier reports as a table
   with download buttons.

### 5.4 Dashboard (`/`)
Greeting, "New project" button (dialog), project **cards**: thumbnail of the first photo (or a house
placeholder), name, last edited, step progress bar (solid), status badge (e.g. "Estimate out of date"), overflow
menu (Duplicate, Delete with `ConfirmDialog`). Empty state with a three-step explainer.

### 5.5 Auth and settings
Centered card on `canvas`, brand mark, clear errors, password visibility toggle; Settings (admin) as grouped cards
with `Switch`es and helper text.

## 6. Accessibility and quality bar

WCAG 2.2 AA: contrast per the token table, visible focus, labels for every control, landmarks, `aria-current` on
the current step, `aria-live` for status messages, `Dialog` focus management, no information by colour alone
(icons and text with every status), keyboard reachable toolbar. Phone check at 390 px: nothing scrolls sideways,
targets 44 px. Tests: every `ui/` component has a test; existing screen tests keep their accessible names (the
redesign changes layout, not wording, except where a screen test is updated on purpose).

## 7. Work plan

| Phase | Work | Owner | Depends on |
|---|---|---|---|
| F0 | Tokens, Inter, `ui/` components with tests, app shell, auth pages, dashboard | agent 1 | none |
| F1 | Project workspace: header strip, step rail and phone bar, footer actions, status logic, split-layout component, Details step | agent 1 | F0 |
| F2 | Photos and Outline and Measure screens in the split workspace | agent 2 | F1 |
| F3 | Materials and Preview screens, guidance cards (Phase 11) | agent 3 | F1, Phase 11 API |
| F4 | Estimate, Report, Settings screens | agent 4 | F1 |
| F5 | Polish: accessibility pass, phone pass, e2e scripts updated, screenshots, docs | me | F2 to F4 |

Agents 2 to 4 start when F1 is merged, and own disjoint files (listed in their briefs). Every agent runs
`npx tsc -b`, `npx oxlint` and `npx vitest run` from PowerShell before finishing and reports what changed.

## 8. Definition of done

All eight steps, the dashboard and auth use the design system; 142+ frontend tests pass (updated where wording
or structure changed on purpose); `npm run build` is clean; `e2e/choose-materials.mjs`, `phone-steps` and
`outline-with-help` still pass; screenshots of every screen on desktop and 390 px are in `docs/screens/`; open
issue 3 (font) is closed.

## F0/F1 notes (written 2026-12-18)

Status: F0 (tokens, `ui/`, shell, auth, dashboard) and F1 (workspace, Details step) are done. Checks: `npx tsc -b`,
`npx oxlint` (0 warnings), `npx vitest run` (309 tests in 52 files) and `npm run build` pass. Screenshots of the
shell, dashboard, auth and every step inside the new workspace are in `docs/screens/` (desktop 1440 px and phone
390 px). `e2e/choose-materials.mjs` passes up to the estimate; its last step (report) fails because of a backend
template error, see "Open problems".

### What exists

- `frontend/src/index.css`: tokens from section 4.1 (plus `line-strong` and `bad-strong`), type scale utilities
  (`text-display`, `text-title`, `text-heading`, `text-body`, `text-small`, `text-label`), `rounded-control` and
  `rounded-card`, one focus ring, Inter Variable (imported in `main.tsx`).
- `frontend/src/ui/` (each with a test): `Button`, `IconButton`, `Card` (+ `CardHeader`, `CardBody`, `CardFooter`),
  `Badge`, `Notice`, `EmptyState`, `Skeleton`, `Spinner`, `PageHeader`, `Field`, `Input`, `Textarea`, `Select`, `Checkbox`,
  `Switch`, `SegmentedControl`, `Tabs`, `Dialog`, `ConfirmDialog`, `Menu` (not in the plan: needed for the account
  menu and the card actions), `Table`, `Stat`, `KeyValueList`, `Swatch`, `SaveState`, `BrandMark`, `Container`, and
  the hooks `useDocumentTitle` and `useMediaQuery`. Everything is exported from `ui/index.ts`.
- `components/FormField.tsx` keeps `FormField`, `inputClass`, `primaryButtonClass`, `secondaryButtonClass`; the strings
  are now built from the `ui` styles, so screens that have not moved look like the rest.
- `frontend/src/workspace/`: `steps.ts` (the eight steps), `stepStatus.ts` (status logic, pure and tested),
  `useProjectOverview.ts` (the data behind the header, rail and project cards), `workspaceContext.ts`
  (`useWorkspace`, `useSelectedDesign`), `useSaveState.ts` (+ `store/saveStateStore.ts`), `StepRail`, `WorkspaceHeader`,
  `WorkspaceFooter` (desktop footer and phone bar), `SplitWorkspace`, `StepNotice`, `DetailsStep` (+ `detailsForm.ts`).

### How the pieces behave (for the step-screen agents)

- **Step buttons are named "N. Label"** exactly as before (`/5\. Choose materials/`), with the status added after a comma
  ("3. Outline the parts, locked: Add a photo first"). Exactly one set exists: the rail on screens of 1024 px and more, the
  dots in the phone bar below that (`useMediaQuery`), so tests and scripts never see duplicates. Locked steps stay
  enabled.
- **Step statuses** (`done`, `todo`, `attention`, `locked` with a reason and the step that fixes it) are computed in
  `computeStepStatuses` from the same queries the steps use (`['images', id]`, `['measurements', id]`, `['variants', id]`,
  `['estimate', designId, project.version]`, `['previews', designId, 'left', project.version]`, `['reports', id]`).
  Invalidate those keys when you change that data and the header and rail follow. A request that fails is "unknown":
  nothing is locked because of it.
- **The step is in the address** (`?step=materials`), the design too (`?design=<id>`).
- **Design in use**: call `useSelectedDesign(project.id)` -> `{ designs, design, designId, setDesignId, isPending }`. Inside the
  workspace it is the header's switcher (the address); outside it (a step rendered alone in a test) it falls back to local
  state and fetches the designs itself. Steps 5 to 8 still keep their own selection today: switch them over.
- **Save indicator**: `useReportSaveState('unsaved' | 'saving' | 'saved' | 'stale' | 'failed', label?)` on every render of a
  step that tracks changes; the header shows it and hides it again when the step unmounts. Until a step reports, the
  header shows nothing (it never claims "saved" for a screen that does not track it). `Details` already reports.
- **Layout**: `<SplitWorkspace photo={...} panel={...} header={...} photoLabel? panelLabel? stickyPhoto? />`. Photo left
  (3fr) and panel right (2fr, at least 20 rem) when the area given to it is 56 rem or wider (a container query, so it is right
  next to the rail), stacked below that. The photo column sticks under the header while the panel scrolls.
- **Step title**: the workspace draws "Step N of 8", the step name as the `h2` and a one-line summary above every step,
  and a warning `Notice` above a locked step. The existing screens still draw their own title under it: remove those.
  Do not add your own page padding or max width: the workspace container does that.
- **Things to avoid because tests and scripts look for them**: a second `role="status"` on the page, a `p.text-3xl`
  (the estimate script reads the first one), the exact texts "Design" (label), "Out of date", "Saved", "Unsaved changes",
  and "Most likely total" outside your own step. The header uses "Design in use", "Estimate out of date", "Not saved yet".
- Sign out is now a menu item in the account menu (open it with the person's name), not a loose button.

### Deviations from the plan

- The project name cannot be renamed inline in the header strip (the plan says it could); rename stays in the Details step and
  in the dashboard card menu.
- The workspace and the top bar inside a project use a 1600 px container instead of 1280 px so the photo gets room next to
  the 240 px rail. Other pages use 1280 px.
- The header strip is sticky from 768 px up; on a phone it scrolls away and the step bar is fixed at the bottom.
- The dashboard's "New project" dialog appears once there is at least one project; an empty dashboard shows the name field
  and "Create project" inline (so the scripts that sign up and create a project in one go keep working).
- The step rail has no collapsed (icons only) mode yet.
- `ProjectChanges` in `api/projects.ts` was widened to the cost fields (a type only), outside the listed files.
- `ToastHost` now dismisses non-error toasts after 6 seconds.
- `#root` in `index.css` is `position: relative; overflow-x: clip`: an absolutely placed screen-reader label inside the
  estimate's scrolling rates table was making the page 76 px wider than a phone, which makes mobile Chrome zoom out.

### Open problems found on the way (not caused by F0/F1)

- Report generation fails in the worker: `jinja2.exceptions.UndefinedError: 'notes' is undefined` at
  `backend/app/templates/report.html` line 131 (`notes.climate`), raised from `render_pdf`. This stops
  `e2e/choose-materials.mjs` and `steps-on-phone.mjs` at their report step. It looks like the Phase 11 backend work in progress.
- `e2e/steps-on-phone.mjs` and `outline-on-phone.mjs` measure sideways scroll as `scrollWidth - innerWidth`. On a phone, mobile
  Chrome widens the layout viewport to fit wide content, so that difference is 0 even when the page overflows. Measure against
  `visualViewport.width` or a fixed 390.
- `e2e/outline-with-help.mjs` needs the segmentation service (`make segmenter`); it was not running here.
- The Docker `web` container keeps its own `node_modules` volume. The two new packages (`@fontsource-variable/inter`,
  `lucide-react`) were installed there with `docker exec houseapp-web-1 npm install --include=dev` (lock file unchanged); a new
  `docker compose up` does the same on start.

## Simplified outline and measure (2026-12-19)

The owner found steps 3 and 4 too complex for a homeowner. The backend and the measurement maths are unchanged; only the screens changed.

**Step 4, Measure: one screen, no tabs.**
- The wall frame is made by itself from every wall outline that is on no frame yet (`lib/frames.ts`, run when the saved work loads in `useGeometryEditor`). An outline with four points is used as it is; any other outline uses its extreme corners (smallest x+y, largest x-y, largest x+y, smallest x-y), and the box around the outline when those do not make a proper four-sided shape. Frames are named "Wall 1", "Wall 2"; the side is the photo's side. They count as how the work started (reducer action `adoptFrames`), so opening the step leaves nothing "unsaved"; they are saved with the first edit. Frames the person made are left alone, and a frame deleted on purpose does not come back until the next load.
- The one question is "How big is the wall?" (width and height, method A). Folded under "I do not know the size": "Use my door as the ruler" (only with a door on that wall; 3 ft x 7 ft; the honest note stays) and "Mark a length I know" (method C, or one length across and one up for a wall seen from a steep angle).
- The result is always below: walls, windows, doors in square feet first, "about 6% either way", at most one notice with three bullets.
- When only some sides have a photo, one paragraph and two buttons ("Treat the other sides as the same as the front", "Leave the other sides out"). Per-side detail, adding a wall and deleting a frame are under "More options".

**Step 3, Outline the parts.** A three-line checklist (with counts), three big part buttons (Wall, Window, Door; the rest under "More parts") that start drawing at once, a toolbar of Outline with help, Undo, More tools and Save, and a selected outline that shows "What is it?" and Delete, the rest under "More options". The outlines list is folded away.

New screenshots: `outline-*` and `measure-*` in `docs/screens/` (desktop and phone).

## Find the parts for me (2026-12-19)

Problem statement 5.2 (the system finds the main parts of the building) is met in step 3 by one button above the part buttons.

- **When it shows.** Only when `GET /segmentation/status` says `find_parts: true` (`hooks/useSegmentationStatus.ts`, shared with "Outline with help", which still depends on `available`). With a configured service that cannot find parts nothing is shown and the hand tools stay as they were.
- **Flow.** "Find the parts for me" calls `POST /images/{id}/find-parts` (`api/segmentation.ts` `findParts`, `hooks/useFindParts.ts`). It takes 10 to 30 seconds: the button is disabled with a spinner, a polite live region says "Looking at your photo... this takes about 15 seconds", and the part buttons and "Outline with help" rest meanwhile. The answer replaces the button card with a card "We found N parts" (`components/outline/FindPartsCard.tsx`): Wall, Windows (n), Doors (n), Other, each row with a tick, the part's colour and, for `confidence: 'check'`, a "check this one" badge; the wall's note is under its row. Sure parts are ticked, "check this one" parts are not. Hovering or focusing a row picks that outline out on the photo.
- **Overlay.** `PhotoCanvas` takes `suggestions` (a list, next to the single `assist` preview): dashed outlines with a white halo in the part's colour, ticked ones strong, unticked faint. They do not listen to the pointer, and clicks on the photo add nothing while they show. Choosing a part to draw by hand, or "Outline with help", puts the suggestions away; Escape does too.
- **Adding.** "Add the ticked parts" dispatches one reducer action, `addRegions`, so one Undo removes them all; the outlines have `source: 'ai'` (it becomes `ai_edited` on the server when moved) and the label's default attributes. Nothing is selected afterwards. A part is left out when an outline of the same label already has a box overlapping its box by more than 50% (`lib/foundParts.ts`, `regionsToAdd`), also inside one answer, so pressing the button twice adds nothing twice; the button card then says so in plain words. The wall is added first so windows and doors draw over it. A railing is a line in the app and the service answers a ring, so its two farthest points are used. The new outlines are unsaved like hand-drawn ones (save indicator, Next shut until Save).
- **Errors.** Any failure (including `DETECTION_UNAVAILABLE`) is one calm notice in the card area with "Try again"; `IMAGE_REJECTED` has its own sentence. No toast, no code. An empty answer says "We could not find any parts in this photo. You can outline them yourself."
- **Tests.** `components/FindParts.test.tsx`, `lib/foundParts.test.ts`, `addRegions` in `lib/editorState.test.ts`; browser script `e2e/find-parts.mjs` (fakes the service in the page; desktop and 390 px phone); screenshots `docs/screens/find-parts-*.png`.


## More parts (2026-12-19)

The problem statement (5.2) names balconies, pillars and columns, parapet walls, gate areas and roof edges next to walls and windows. They were outline kinds already but hidden under "More parts"; now they are first-class.

- **Part buttons** (`components/outline/PartButtons.tsx`). Row 1: big Wall, Window, Door. Row 2 (smaller, always visible, group "Other parts of the house"): Balcony, Pillar or column, Gate, Railing, Roof edge, Parapet. "More parts" keeps Part of a wall, Compound wall and Tree, car or pole in front, with one help line saying what each is for. Every button arms the Draw tool as before (lines: click along them and press Finish outline). The options of each kind are unchanged under "More options" of the selected outline (`RegionPanel.tsx`).
- **Checklist** (`lib/outlineCounts.ts`, `countsLine`). "Walls 1, Windows 2, Doors 1" plus, only when outlined, "Balconies, Pillars, Gates, Railings, Roof edges, Parapets" in that order. The count line keeps the "Walls 1" style (plural word, then the number) for every count, including 1.
- **Find the parts** (`lib/foundParts.ts`, `api/segmentation.ts`). New labels `gate`, `parapet`, `roof_edge`; optional `geometry_type`. Groups in order: Wall, Windows, Doors, Gates, Balconies, Pillars and columns, Railings, Roof edges, Parapets (the new groups always show their count; "Other" remains for anything unknown). A `polyline` answer for a line kind (railing, roof edge) is kept as the open line it is (clamped to the photo, never closed); a polygon sent for a line kind still becomes a line through its two farthest points; `geometry_type` is ignored for a closed kind (a gate or a parapet stays a closed shape). Duplicate rule for lines: the line's box padded by 4 px or 3% of its longer side, same label, overlap above 50%. `PhotoCanvas` already drew line kinds open (not closed, no fill, dashed, thicker on hover), so it needed no change.
- **What we measured** (`components/measure/MeasureResult.tsx`). Rows for Gates, Balconies, Pillars (area), Railings and Roof edges (running length first, then "Surface to cover", length times the height set), Parapets (area), each with its count and "about n% either way", only when present; one sentence says what each shown figure means. Parts with no row of their own (Part of a wall, Compound wall) stay in "Also counted". The band comes from the area figure: the totals carry no band for lengths.
- **Tests.** `components/outline/PartButtons.test.tsx` (buttons and checklist counts), `components/measure/MeasureResult.test.tsx`, `lib/foundParts.test.ts`, `components/FindParts.test.tsx`, `components/GeometryEditor.test.tsx`; browser scripts `e2e/find-parts.mjs` and `e2e/outline-and-measure.mjs` extended; screenshots `docs/screens/parts-*.png`.

## Home page (2026-12-19)

The owner found the home page too bland: nothing but the project cards. `/` now has two faces, chosen in `pages/HomePage.tsx` (the loading state is the same skeleton as `RequireAuth`, now exported as `AuthLoading`).

- **Signed out: `pages/home/LandingPage.tsx`.** Hero with the name (`BRAND`, `TAGLINE`) and the one-sentence promise, two buttons (Create an account, Sign in) and two small links (Try the sample photos, Watch the walkthrough); "The three problems it solves" (cannot picture it, not sure which material, cost is a guess); "How it works" as six numbered steps; "Works with real photos" (three samples with captions and credits); "Who it is for" (homeowners first, then contractors and architects, builders and real-estate consultants, material suppliers); a footer "Estimates are advisory, not quotations" with links to Limitations and the guide. `/projects/:id` and `/settings` still send a signed-out visitor to the sign-in page. Signing out now lands on this page, not on the sign-in page.
- **Signed in: `DashboardPage`.** "Hello, <first name>" and the **New project** button; a **Continue** card (`home/ContinueCard.tsx`) for the project changed most recently (`home/mostRecent.ts`), with its name, the card headline, the progress bar of the eight steps, "Next: step N, <name>" and a button that opens the project on the step that still needs the person (`?step=`). It reads `useProjectOverview`, `projectHeadline`, `stepsDone` and `nextStepToDo`, so it shares the project cards' queries and logic. Then a compact "How it works" strip, "Need a photo? Try a sample" (three thumbnails to `/help/photos`) and the **Your projects** grid. With no project the same promise is shown as a panel above the existing form (input **New project name**, button **Create project** unchanged), followed by the six steps in full and the samples.
- **Shared content** is in `pages/home/homeContent.tsx` (promise, six steps, problems, audiences, the three samples). Words follow `content/limitations.md`: the preview is "your own photo with the new colours and finishes", not an AI picture; nothing says the app finds parapets, gates or roof edges.
- **Accessible names kept for the scripts:** the Continue card's progress bar is named "Progress so far" and its project name is a heading, not a link, so `getByRole('link', { name: <project name> })` still finds only the project card.
- **Tests:** `pages/home/LandingPage.test.tsx`, new cases in `pages/DashboardPage.test.tsx` (Continue card, samples, empty state, strip) and `App.test.tsx` (landing when signed out, dashboard when signed in, loading state, `/projects/:id` still guarded). Browser script `e2e/home-screens.mjs` writes `docs/screens/home-*.png` (landing, empty state, dashboard at 1440 and 390 px) and checks there is no sideways scroll.
