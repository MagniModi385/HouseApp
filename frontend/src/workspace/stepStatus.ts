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
 * locked     the step before it is not finished (the reason says what is missing). A locked step still
 *            opens: it is guidance, not a wall.
 */
export type StepState = 'done' | 'todo' | 'attention' | 'locked'

export interface StepStatus {
  state: StepState
  /** Plain words: what is missing (locked) or what to look at (attention). */
  reason?: string
  /** The step that fixes it. */
  fix?: StepId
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

const USABLE = ['accepted', 'accepted_with_warnings']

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

/** The measured wall area in square metres (openings taken off), 0 when nothing is measured. */
export const wallAreaM2 = (measurements: Measurements): number => measurements.totals.wall?.area_m2 ?? 0

const MEASURE_ATTENTION: Record<string, string> = {
  PLANE_NOT_CALIBRATED: 'A wall still needs its size',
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
  const regions = measurements ? regionCount(measurements) : undefined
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
    else if (images.some((i) => i.status === 'checking' || i.status === 'check_pending')) {
      status.upload = { state: 'todo' }
    } else if (images.length > 0) {
      status.upload = { state: 'attention', reason: 'No photo can be used yet. Open it to see why.' }
    }
  }

  // 3. Outline
  if (regions !== undefined && regions > 0) status.regions = { state: 'done' }
  else if (usable === 0 && regions !== undefined) {
    status.regions = { state: 'locked', reason: 'Add a photo first', fix: 'upload' }
  }

  // 4. Measure
  if (measurements && area !== undefined && regions !== undefined) {
    if (area > 0) {
      const code = measurements.warnings.map((w) => w.code).find((c) => c in MEASURE_ATTENTION)
      status.measure = code
        ? { state: 'attention', reason: MEASURE_ATTENTION[code], fix: 'measure' }
        : { state: 'done' }
    } else if (regions === 0) {
      status.measure =
        usable === 0
          ? { state: 'locked', reason: 'Add a photo first', fix: 'upload' }
          : { state: 'locked', reason: 'Outline the walls first', fix: 'regions' }
    }
  }

  // 5. Materials
  if (assigned) status.materials = { state: 'done' }
  else if (assigned === false && area === 0) {
    status.materials = { state: 'locked', reason: 'Measure a wall first', fix: 'measure' }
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
    }
  }

  // 7. Estimate
  if (assigned === false) {
    status.estimate = { state: 'locked', reason: CHOOSE_FIRST, fix: 'materials' }
  } else if (estimate) {
    status.estimate = estimate.stale
      ? { state: 'attention', reason: OUT_OF_DATE, fix: 'estimate' }
      : { state: 'done' }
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

  return status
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
