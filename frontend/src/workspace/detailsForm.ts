import type { Climate, DisplayUnits, Project, ProjectChanges, SurfaceCondition } from '../api/projects'
import { M2_TO_SQFT } from '../lib/geometry'
import { fromMinor, toMinor } from '../lib/money'

export type ScaffoldingMode = Project['scaffolding_mode']

/** What the Details form holds. Numbers are kept as the text the person typed. */
export interface DetailsForm {
  name: string
  storeys: number
  surface: SurfaceCondition
  /** The weather; 'none' is "not chosen". Feeds the material advice. */
  climate: Climate
  units: DisplayUnits
  contingency: string
  taxMaterial: string
  taxLabour: string
  scaffoldingMode: ScaffoldingMode
  /** In rupees: per sq ft or per m² (by the units), or the fixed amount. */
  scaffoldingRate: string
}

const trimNumber = (n: number) => String(Math.round(n * 100) / 100)

/** The rate as typed: a per-area rate follows the display units (sq ft first). */
function rateText(minor: number, mode: ScaffoldingMode, units: DisplayUnits): string {
  if (minor <= 0) return ''
  if (mode === 'per_m2' && units === 'imperial') return fromMinor(minor / M2_TO_SQFT)
  return fromMinor(minor)
}

export function toForm(project: Project): DetailsForm {
  return {
    name: project.name,
    storeys: project.storeys,
    surface: project.surface_condition,
    // an older answer without the field means "not chosen"
    climate: project.climate ?? 'none',
    units: project.display_units,
    contingency: trimNumber(project.contingency_pct),
    taxMaterial: trimNumber(project.tax_pct_material),
    taxLabour: trimNumber(project.tax_pct_labour),
    scaffoldingMode: project.scaffolding_mode,
    scaffoldingRate: rateText(project.scaffolding_rate_minor, project.scaffolding_mode, project.display_units),
  }
}

export const sameForm = (a: DetailsForm, b: DetailsForm) =>
  (Object.keys(a) as (keyof DetailsForm)[]).every((key) => a[key] === b[key])

/** Changing the units while a per-area rate is typed in converts it, so the money stays the same. */
export function changeUnits(form: DetailsForm, units: DisplayUnits): DetailsForm {
  if (units === form.units) return form
  let { scaffoldingRate } = form
  const minor = toMinor(form.scaffoldingRate)
  if (form.scaffoldingMode === 'per_m2' && minor != null) {
    const perM2 = form.units === 'imperial' ? minor * M2_TO_SQFT : minor
    scaffoldingRate = units === 'imperial' ? fromMinor(perM2 / M2_TO_SQFT) : fromMinor(perM2)
  }
  return { ...form, units, scaffoldingRate }
}

export type DetailsErrors = Partial<Record<'name' | 'contingency' | 'taxMaterial' | 'taxLabour' | 'scaffoldingRate', string>>

function percent(text: string): number | null {
  const value = Number(text.trim())
  return text.trim() !== '' && Number.isFinite(value) && value >= 0 && value <= 50 ? value : null
}

export function validate(form: DetailsForm): DetailsErrors {
  const errors: DetailsErrors = {}
  if (!form.name.trim()) errors.name = 'Give the project a name.'
  const message = 'Enter a number from 0 to 50.'
  if (percent(form.contingency) == null) errors.contingency = message
  if (percent(form.taxMaterial) == null) errors.taxMaterial = message
  if (percent(form.taxLabour) == null) errors.taxLabour = message
  if (form.scaffoldingMode !== 'none' && form.scaffoldingRate.trim() !== '' && toMinor(form.scaffoldingRate) == null) {
    errors.scaffoldingRate = 'Enter an amount in rupees.'
  }
  return errors
}

/** The rate in paise as the server keeps it (per m², or the fixed amount). */
function rateMinor(form: DetailsForm): number {
  const minor = toMinor(form.scaffoldingRate) ?? 0
  return form.scaffoldingMode === 'per_m2' && form.units === 'imperial'
    ? Math.round(minor * M2_TO_SQFT)
    : minor
}

/**
 * What to send. The four basic fields always go (as they always have); the climate and the cost
 * fields go only when they changed, so saving the basics never touches them.
 */
export function toChanges(form: DetailsForm, project: Project): ProjectChanges {
  const changes: ProjectChanges = {
    name: form.name.trim(),
    storeys: form.storeys,
    surface_condition: form.surface,
    display_units: form.units,
  }
  const base = toForm(project)
  if (form.climate !== base.climate) changes.climate = form.climate
  if (form.contingency !== base.contingency) changes.contingency_pct = Number(form.contingency)
  if (form.taxMaterial !== base.taxMaterial) changes.tax_pct_material = Number(form.taxMaterial)
  if (form.taxLabour !== base.taxLabour) changes.tax_pct_labour = Number(form.taxLabour)
  if (form.scaffoldingMode !== base.scaffoldingMode) changes.scaffolding_mode = form.scaffoldingMode
  if (
    form.scaffoldingRate !== base.scaffoldingRate ||
    form.units !== base.units ||
    form.scaffoldingMode !== base.scaffoldingMode
  ) {
    const next = form.scaffoldingMode === 'none' ? project.scaffolding_rate_minor : rateMinor(form)
    if (next !== project.scaffolding_rate_minor) changes.scaffolding_rate_minor = next
  }
  return changes
}
