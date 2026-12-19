import type { Estimate } from '../api/estimates'
import type { Measurements } from '../api/geometry'
import type { ImageItem } from '../api/images'
import type { Variant } from '../api/materials'
import type { PhotoPreview } from '../api/renders'
import type { Report } from '../api/reports'
import { STEPS, type StepId } from './steps'

/**
 * done       the step has what it needs
 * todo       open and waiting (nothing wrong)
 * attention  something needs a second look (the reason says what)
 * locked     an earlier step is not finished (the reason says which). A locked step does not open: you
 *            cannot go on until the step before it is complete.
 *
 * A step that is `todo` (or `attention` with `blocking`) is NOT complete: it stops everything after it.
 */
export type StepState = 'done' | 'todo' | 'attention' | 'locked'

export interface StepStatus {
  state: StepState
  /** Plain words: what is missing (locked) or what to look at (attention). */
  reason?: string
  /** The step that fixes it. */
  fix?: StepId
  /** What is still missing in plain words, for a step that is not complete ("Outline at least one wall"). */
  needs?: string
  /** An `attention` step that is still not complete, so it also stops the steps after it. */
  blocking?: boolean
}

/** What we know about the project. A field that is `undefined` has not loaded (or failed): nothing is locked because of it. */
export interface StepInputs {
  images?: ImageItem[]
  measurements?: Measurements
  /** All designs of the project. */
  variants?: Variant[]
  /** The design in use (the one shown in the header). */
  design?: Variant | null
  /** `null` means "none made yet". */
  estimate?: Estimate | null
  /** Previews of the design in use (the first light). */
  previews?: PhotoPreview[]
  reports?: Report[]
}

/** Words for screen readers, added to the name of a step button. */
export function stateWords(state: StepState, reason?: string): string {
  if (state === 'done') return ', done'
  if (state === 'attention') return `, needs attention${reason ? `: ${reason}` : ''}`
  if (state === 'locked') return `, locked${reason ? `: ${reason}` : ''}`
  return ''
}

// A photo whose automatic check was delayed (the service is busy or over its limit) can still be worked on:
// the person carries on and presses Check again later. Only a refusal, or a check still running, holds step 2.
const USABLE = ['accepted', 'accepted_with_warnings', 'check_pending']

export const usablePhotos = (images: ImageItem[]) => images.filter((i) => USABLE.includes(i.status))

/**
 * How many outlines the project has. The server only counts the ones inside a wall in its totals,
 * so outlines not yet on a wall are counted from its warnings.
 */
export function regionCount(measurements: Measurements): number {
  const inWalls = measurements.sides.reduce(
    (sum, side) => sum + side.planes.reduce((n, plane) => n + plane.regions.length, 0),
    0,
  )
  const loose = measurements.warnings.filter((w) => w.code === 'REGION_NOT_ON_A_WALL').length
  return inWalls + loose
}

/** How many wall outlines the project has (on a wall frame or not): a house cannot be measured without one. */
export function wallOutlineCount(measurements: Measurements): number {
  const inWalls = measurements.sides.reduce(
    (sum, side) =>
      sum + side.planes.reduce((n, plane) => n + plane.regions.filter((r) => r.label === 'wall').length, 0),
    0,
  )
  const loose = measurements.warnings.filter((w) => w.code === 'REGION_NOT_ON_A_WALL' && w.label === 'wall').length
  return inWalls + loose
}

/** The measured wall area in square metres (openings taken off), 0 when nothing is measured. */
export const wallAreaM2 = (measurements: Measurements): number => measurements.totals.wall?.area_m2 ?? 0

const MEASURE_ATTENTION: Record<string, string> = {
  WALL_SIZE_IMPLAUSIBLE: 'A wall size looks unusual: please check it',
  WALL_TOO_TALL_FOR_STOREYS: 'A wall looks too tall for the storeys: please check it',
  REGION_NOT_ON_A_WALL: 'Some outlines are not on a wall yet',
  PLANE_HAS_NO_SIDE: 'A wall is not linked to a side of the house',
}

const CHOOSE_FIRST = 'Choose a material first'
const OUT_OF_DATE = 'Out of date: your choices changed'

export function computeStepStatuses(input: StepInputs): Record<StepId, StepStatus> {
  const { images, measurements, design, estimate, previews, reports } = input

  const usable = images ? usablePhotos(images).length : undefined

  const walls = measurements ? wallOutlineCount(measurements) : undefined
  const area = measurements ? wallAreaM2(measurements) : undefined
  // Whether the design in use has any material chosen. Unknown until the designs have loaded.
  const assigned = input.variants === undefined ? undefined : (design?.assignment_count ?? 0) > 0

  const status: Record<StepId, StepStatus> = {
    details: { state: 'done' },
    upload: { state: 'todo' },
    regions: { state: 'todo' },
    measure: { state: 'todo' },
    materials: { state: 'todo' },
    preview: { state: 'todo' },
    estimate: { state: 'todo' },
    report: { state: 'todo' },
  }

  // 2. Photos
  if (images) {
    if (usable) status.upload = { state: 'done' }
    else if (images.some((i) => i.status === 'checking')) {
      status.upload = { state: 'todo', needs: 'Wait for the photo check to finish.' }
    } else if (images.length > 0) {
      status.upload = {
        state: 'attention',
        reason: 'No photo can be used yet. Open it to see why.',
        blocking: true,
        needs: 'Add a photo that can be used.',
      }
    } else {
      status.upload = { state: 'todo', needs: 'Add at least one photo of the house.' }
    }
  }

  // 3. Outline
  if (walls !== undefined && walls > 0) status.regions = { state: 'done' }
  else if (usable === 0 && walls !== undefined) {
    status.regions = { state: 'locked', reason: 'Add a photo first', fix: 'upload' }
  } else if (walls !== undefined) {
    status.regions = { state: 'todo', needs: 'Outline at least one wall on a photo, then press Save.' }
  }

  // 4. Measure
  if (measurements && area !== undefined && walls !== undefined) {
    const codes = measurements.warnings.map((w) => w.code)
    const unsized = codes.includes('PLANE_NOT_CALIBRATED')
    if (walls === 0) {
      status.measure =
        usable === 0
          ? { state: 'locked', reason: 'Add a photo first', fix: 'upload' }
          : { state: 'locked', reason: 'Outline the walls first', fix: 'regions' }
    } else if (area > 0 && !unsized) {
      const code = codes.find((c) => c in MEASURE_ATTENTION)
      status.measure = code
        ? { state: 'attention', reason: MEASURE_ATTENTION[code], fix: 'measure' }
        : { state: 'done' }
    } else {
      status.measure = {
        state: 'todo',
        needs: unsized
          ? 'Type the width and height of each wall.'
          : codes.includes('PLANE_HAS_NO_SIDE')
            ? 'Say which side of the house each wall is on.'
            : 'Type the wall\u2019s width and height.',
      }
    }
  }

  // 5. Materials
  if (assigned) status.materials = { state: 'done' }
  else if (assigned === false && area === 0) {
    status.materials = { state: 'locked', reason: 'Measure a wall first', fix: 'measure' }
  } else if (assigned === false) {
    status.materials = { state: 'todo', needs: 'Choose a material for at least one part.' }
  }

  // 6. Preview
  if (assigned === false) {
    status.preview = { state: 'locked', reason: CHOOSE_FIRST, fix: 'materials' }
  } else if (previews) {
    const made = previews.filter((p) => p.render?.status === 'succeeded')
    if (made.some((p) => p.render?.stale)) {
      status.preview = { state: 'attention', reason: OUT_OF_DATE, fix: 'preview' }
    } else if (made.length > 0) {
      status.preview = { state: 'done' }
    } else {
      status.preview = { state: 'todo', needs: 'Press Make preview.' }
    }
  }

  // 7. Estimate
  if (assigned === false) {
    status.estimate = { state: 'locked', reason: CHOOSE_FIRST, fix: 'materials' }
  } else if (estimate) {
    status.estimate = estimate.stale
      ? { state: 'attention', reason: OUT_OF_DATE, fix: 'estimate' }
      : { state: 'done' }
  } else if (estimate === null) {
    status.estimate = { state: 'todo', needs: 'Press Work out the estimate.' }
  }

  // 8. Report
  if (assigned === false) {
    status.report = { state: 'locked', reason: CHOOSE_FIRST, fix: 'materials' }
  } else if (estimate === null) {
    status.report = { state: 'locked', reason: 'Make the estimate first', fix: 'estimate' }
  } else if (reports) {
    const made = reports.some(
      (r) => r.status === 'succeeded' && (!design || r.variant_id === design.id),
    )
    if (made) status.report = { state: 'done' }
  }

  return gate(status, input)
}

/**
 * Nothing opens until the step before it is complete: the first step that is not complete keeps its
 * own state, and every step after it becomes locked ("Finish step 3 first"). A step whose data has not
 * loaded yet counts as complete, so the page never locks itself while it is still loading.
 */
function gate(status: Record<StepId, StepStatus>, input: StepInputs): Record<StepId, StepStatus> {
  const { images, measurements, variants, design, estimate, previews } = input
  const assigned = variants === undefined ? undefined : (design?.assignment_count ?? 0) > 0
  const known: Record<StepId, boolean> = {
    details: true,
    upload: images !== undefined,
    regions: measurements !== undefined && images !== undefined,
    measure: measurements !== undefined && images !== undefined,
    materials: variants !== undefined,
    preview: variants !== undefined && (assigned === false || previews !== undefined),
    estimate: estimate !== undefined,
    report: false,
  }
  const incomplete = (id: StepId) => {
    const st = status[id]
    return known[id] && (st.state === 'todo' || st.state === 'locked' || (st.state === 'attention' && st.blocking === true))
  }
  const index = STEPS.findIndex((step) => incomplete(step.id))
  if (index < 0) return status
  const blocker = STEPS[index]
  const result = { ...status }
  for (const step of STEPS.slice(index + 1)) {
    result[step.id] = { state: 'locked', reason: `Finish step ${blocker.number} first`, fix: blocker.id }
  }
  return result
}

/** Why a step cannot be opened yet, in plain words; null when it can be. */
export function whyLocked(statuses: Record<StepId, StepStatus>, id: StepId): string | null {
  const st = statuses[id]
  if (st.state !== 'locked') return null
  const blocker = st.fix ? statuses[st.fix] : undefined
  return blocker?.needs ?? st.reason ?? 'Finish the step before it first.'
}

/** How many of the eight steps are done. */
export function stepsDone(statuses: Record<StepId, StepStatus>): number {
  return STEPS.filter((step) => statuses[step.id].state === 'done').length
}

/** The first step that still needs you (not done, not locked), for "continue where you left off". */
export function nextStepToDo(statuses: Record<StepId, StepStatus>): StepId | null {
  const next = STEPS.find((step) => ['todo', 'attention'].includes(statuses[step.id].state))
  return next ? next.id : null
}

export interface ProjectHeadline {
  tone: 'neutral' | 'brand' | 'ok' | 'warn'
  text: string
}

/** One short phrase for the project card. */
export function projectHeadline(statuses: Record<StepId, StepStatus>): ProjectHeadline {
  if (statuses.estimate.state === 'attention') return { tone: 'warn', text: 'Estimate out of date' }
  if (statuses.preview.state === 'attention') return { tone: 'warn', text: 'Preview out of date' }
  if (statuses.measure.state === 'attention') return { tone: 'warn', text: 'Check the measurements' }
  if (statuses.upload.state === 'attention') return { tone: 'warn', text: 'Photo needs a look' }
  if (statuses.report.state === 'done') return { tone: 'ok', text: 'Report ready' }
  if (statuses.estimate.state === 'done') return { tone: 'ok', text: 'Estimate ready' }
  if (statuses.materials.state === 'done') return { tone: 'brand', text: 'Materials chosen' }
  if (statuses.measure.state === 'done') return { tone: 'brand', text: 'Measured' }
  if (statuses.regions.state === 'done') return { tone: 'brand', text: 'Outlined' }
  if (statuses.upload.state === 'done') return { tone: 'brand', text: 'Photos added' }
  return { tone: 'neutral', text: 'Just started' }
}
