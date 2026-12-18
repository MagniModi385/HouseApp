import {
  Calculator,
  Camera,
  FileText,
  Image,
  Palette,
  PencilRuler,
  Ruler,
  SlidersHorizontal,
  type LucideIcon,
} from 'lucide-react'

export type StepId =
  | 'details'
  | 'upload'
  | 'regions'
  | 'measure'
  | 'materials'
  | 'preview'
  | 'estimate'
  | 'report'

export type StepGroup = 'Set up' | 'Measure' | 'Design'

export interface StepInfo {
  id: StepId
  /** 1 to 8. The number is part of the name of the step's button ("5. Choose materials"). */
  number: number
  label: string
  group: StepGroup
  /** One line for the page: what you do here. */
  summary: string
  icon: LucideIcon
}

// The labels are what the tests and the browser scripts look for: do not reword them.
export const STEPS: StepInfo[] = [
  { id: 'details', number: 1, label: 'Project details', group: 'Set up', summary: 'Tell us about the building.', icon: SlidersHorizontal },
  { id: 'upload', number: 2, label: 'Upload photos', group: 'Set up', summary: 'Add photos of each side of the house.', icon: Camera },
  { id: 'regions', number: 3, label: 'Outline the parts', group: 'Measure', summary: 'Mark the walls, windows and doors on the photo.', icon: PencilRuler },
  { id: 'measure', number: 4, label: 'Measure', group: 'Measure', summary: 'Tell us how big the wall is and we work out the areas.', icon: Ruler },
  { id: 'materials', number: 5, label: 'Choose materials', group: 'Design', summary: 'Pick a paint, tile or finish for each part.', icon: Palette },
  { id: 'preview', number: 6, label: 'Preview', group: 'Design', summary: 'See your house with the new materials.', icon: Image },
  { id: 'estimate', number: 7, label: 'Estimate', group: 'Design', summary: 'See what it is likely to cost.', icon: Calculator },
  { id: 'report', number: 8, label: 'Report', group: 'Design', summary: 'Make a PDF to keep or share.', icon: FileText },
]

export const STEP_GROUPS: StepGroup[] = ['Set up', 'Measure', 'Design']

export const DEFAULT_STEP: StepId = 'details'

export function isStepId(value: string | null | undefined): value is StepId {
  return STEPS.some((step) => step.id === value)
}

export function stepById(id: StepId): StepInfo {
  return STEPS.find((step) => step.id === id) ?? STEPS[0]
}
