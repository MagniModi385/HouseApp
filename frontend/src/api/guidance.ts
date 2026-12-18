import { apiFetch } from './client'
import type { Climate } from './projects'

// What the material guidance endpoints return (docs/material-guidance.md). The text in `message`,
// `pros`, `cons` and `note` is plain language, ready to show. `code` is never shown.

export type Verdict = 'good' | 'ok' | 'caution'
export type Severity = 'caution' | 'note'

export interface GuidanceWarning {
  code: string
  message: string
  severity: Severity
}

export interface MaterialGuidance {
  material_id: string | null
  slug: string
  name: string
  category: string
  /** 0 to 100, higher is better. */
  score: number
  verdict: Verdict
  /** "Good choice", "Fine, with care" or "Think twice". */
  verdict_label: string
  pros: string[]
  cons: string[]
  warnings: GuidanceWarning[]
}

export interface ChosenMaterialGuidance extends MaterialGuidance {
  /** The colour, coats and tile size picked with it. */
  options: Record<string, unknown>
}

interface ClimateFields {
  climate: Climate
  climate_name: string
  climate_about: string
  /** False while the project's climate is "not chosen": the advice is then general. */
  climate_chosen: boolean
  storeys: number
}

/** The catalogue ranked for one kind of part, best first. */
export interface LabelGuidance extends ClimateFields {
  label: string
  label_name: string
  /** Set when the catalogue has nothing for this part (a window, for example). */
  note: string | null
  materials: MaterialGuidance[]
}

export interface PartGuidance {
  region_id: string | null
  side_id: string | null
  side: string | null
  label: string
  label_name: string
  /** As in the report, for example "Front: Wall 1". */
  name: string
  note: string | null
  /** The best three, best first. */
  recommendations: MaterialGuidance[]
  /** What this design chose for the part, judged; null when nothing is chosen. */
  assigned: ChosenMaterialGuidance | null
}

export interface DesignWarning extends GuidanceWarning {
  part: string
  region_id: string | null
  side_id: string | null
  /** The chosen material's name. */
  material: string
  slug: string
}

export interface DesignGuidance extends ClimateFields {
  variant_id: string
  project_id: string
  project_version: number
  parts: PartGuidance[]
  warnings: DesignWarning[]
}

export const getLabelGuidance = (projectId: string, label: string) =>
  apiFetch<LabelGuidance>(`/projects/${projectId}/guidance/materials?label=${encodeURIComponent(label)}`)

export const getDesignGuidance = (variantId: string) =>
  apiFetch<DesignGuidance>(`/variants/${variantId}/guidance`)
