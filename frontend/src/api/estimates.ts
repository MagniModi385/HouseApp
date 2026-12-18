import { apiFetch, jsonBody } from './client'

export interface CostLine {
  kind: 'material' | 'labour' | 'preparation' | 'scaffolding'
  category: string
  description: string
  buy: string | null
  qty: number | null
  unit: string | null
  amount_minor: number
  low_minor: number
  high_minor: number
  formula: string
  rate_source: 'catalogue' | 'project'
  rates_updated_at: string | null
  is_sample: boolean
}

export interface Totals {
  material: number
  labour: number
  preparation: number
  scaffolding: number
  subtotal: number
  contingency: number
  tax_material: number
  tax_labour: number
  tax: number
  grand_total: number
  low: number
  high: number
  by_category: Record<string, number>
}

export interface Estimate {
  id: string
  variant_id: string
  variant_name: string
  created_at: string
  stale: boolean
  lines: CostLine[]
  totals: Totals
  assumptions: { code: string; side?: string; material?: string; what?: string }[]
  warnings: { code: string; material?: string }[]
  currency: string
}

export interface RateRow {
  material_id: string
  slug: string
  name: string
  category: string
  unit: string
  labour_unit: string
  catalogue_rate_minor: number
  catalogue_labour_minor: number
  catalogue_wastage_pct: number
  rates_updated_at: string | null
  rates_source: string
  is_sample: boolean
  rate_per_unit_minor: number | null
  labour_rate_minor: number | null
  wastage_pct: number | null
}

export interface RateChange {
  material_id: string
  rate_per_unit_minor?: number | null
  labour_rate_minor?: number | null
  wastage_pct?: number | null
}

export interface Comparison {
  variants: { variant_id: string; name: string; totals: Totals }[]
  categories: string[]
}

export const getEstimate = (variantId: string) =>
  apiFetch<Estimate | null>(`/variants/${variantId}/estimate`)

export const makeEstimate = (variantId: string) =>
  apiFetch<Estimate>(`/variants/${variantId}/estimate`, { method: 'POST' })

export const getRates = (projectId: string) =>
  apiFetch<{ rows: RateRow[] }>(`/projects/${projectId}/rate-overrides`)

export const putRates = (projectId: string, overrides: RateChange[]) =>
  apiFetch<{ rows: RateRow[] }>(`/projects/${projectId}/rate-overrides`, {
    method: 'PUT',
    ...jsonBody({ overrides }),
  })

export const compareDesigns = (projectId: string, variantIds: string[]) =>
  apiFetch<Comparison>(`/projects/${projectId}/estimates/compare?variants=${variantIds.join(',')}`)
