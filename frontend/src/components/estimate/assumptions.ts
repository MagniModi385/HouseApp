import type { Estimate } from '../../api/estimates'
import type { NoticeTone } from '../../ui'
import type { StepId } from '../../workspace/steps'

type Assumption = Estimate['assumptions'][number]

const SIDE_NAMES: Record<string, string> = { front: 'front', left: 'left side', right: 'right side', rear: 'back' }

type AssumptionText = (side?: string, material?: string, what?: string) => string

// What each assumption says on the screen. The words are checked by the tests: change them with care.
const TEXTS: Record<string, AssumptionText> = {
  SAMPLE_RATES: () => 'Some rates are sample values, not real prices. Replace them with your own below.',
  SIDE_EXCLUDED: (side) => `The ${SIDE_NAMES[side ?? ''] ?? side} of the house is left out.`,
  SIDE_TYPED_IN: (side) => `The ${SIDE_NAMES[side ?? ''] ?? side} uses the size you typed in.`,
  DEFAULT_DOOR_SIZE: () => 'A standard door size was used to set the scale on at least one wall (about ±10%).',
  SINGLE_LENGTH_SCALE: () => 'One length was used to set the scale on at least one wall (about ±15%).',
  PLASTERING_EXCLUDED: () => 'Bare brick needs plastering first. Plastering is not in this estimate.',
  NO_SCAFFOLDING: () => 'Scaffolding is not included. Add it in the project details if you need it.',
  SCAFFOLDING_ABOVE_GROUND: () => 'Scaffolding is priced for the part of the finished area above the ground floor.',
  COST_PER_AREA_UNUSUAL: () => 'The cost per square metre looks unusual. Check the rates and the quantities.',
  RATE_FAR_FROM_CATALOGUE: (_side, material, what) => `The ${what} rate you entered for ${material} is far from the catalogue figure. Check it.`,
  CHECK_MEASUREMENTS: () => 'Some measurements look wrong (see the warnings in step 4). The estimate follows them.',
  REGION_NOT_MEASURED: () => 'A part has no scale yet, so it is left out.',
  REGION_NOT_ON_A_WALL: () => 'A part is not on any wall, so it is left out.',
  SIDE_NOT_MANUAL: () => 'A side has a material but no typed-in size, so it is left out.',
}

// A code the screen has no words for yet must never reach the page: say so in plain words instead.
const FALLBACK: AssumptionText = () => 'Another assumption applies to this estimate.'

/** Things that can make the figure wrong: shown in amber. The rest only say what was taken for granted. */
const WARNINGS = new Set([
  'SAMPLE_RATES',
  'PLASTERING_EXCLUDED',
  'COST_PER_AREA_UNUSUAL',
  'RATE_FAR_FROM_CATALOGUE',
  'CHECK_MEASUREMENTS',
  'REGION_NOT_MEASURED',
  'REGION_NOT_ON_A_WALL',
  'SIDE_NOT_MANUAL',
])

/** Where to go to fix an assumption: a step, or the rates table on this page. */
export type AssumptionFix = { label: string; step: StepId } | { label: string; rates: true }

const FIXES: Record<string, AssumptionFix> = {
  SAMPLE_RATES: { label: 'Change the rates', rates: true },
  RATE_FAR_FROM_CATALOGUE: { label: 'Check the rates', rates: true },
  COST_PER_AREA_UNUSUAL: { label: 'Check the rates', rates: true },
  PLASTERING_EXCLUDED: { label: 'Open the project details', step: 'details' },
  NO_SCAFFOLDING: { label: 'Open the project details', step: 'details' },
  CHECK_MEASUREMENTS: { label: 'Check the measurements', step: 'measure' },
  REGION_NOT_MEASURED: { label: 'Open Measure', step: 'measure' },
  REGION_NOT_ON_A_WALL: { label: 'Open Outline', step: 'regions' },
  SIDE_NOT_MANUAL: { label: 'Open Measure', step: 'measure' },
  DEFAULT_DOOR_SIZE: { label: 'Open Measure', step: 'measure' },
  SINGLE_LENGTH_SCALE: { label: 'Open Measure', step: 'measure' },
}

export interface AssumptionView {
  key: string
  text: string
  tone: NoticeTone
  fix?: AssumptionFix
}

/** The assumptions ready to show: warnings first, then the plain statements, each in the order the server gave them. */
export function assumptionViews(assumptions: Assumption[]): AssumptionView[] {
  const views = assumptions.map((a, i) => ({
    key: `${a.code}-${a.side ?? ''}-${i}`,
    text: (TEXTS[a.code] ?? FALLBACK)(a.side, a.material, a.what),
    tone: (WARNINGS.has(a.code) ? 'warn' : 'info') as NoticeTone,
    fix: FIXES[a.code],
  }))
  return [...views.filter((v) => v.tone === 'warn'), ...views.filter((v) => v.tone === 'info')]
}
