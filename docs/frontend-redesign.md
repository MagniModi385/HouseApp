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
Top bar 56 px: brand mark and "HouseApp", "Projects" link, spacer, account menu (name, Settings for admins,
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
