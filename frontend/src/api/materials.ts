import { apiFetch, jsonBody } from './client'

export interface Shade {
  name: string
  hex: string
}

export interface TileSize {
  key: string
  label: string
}

export interface Material {
  id: string
  slug: string
  name: string
  category: string
  applicable_labels: string[]
  calc_method: 'coverage' | 'area' | 'pieces' | 'length' | 'count'
  unit: string
  default_coats: number
  tile_sizes: TileSize[]
  durability_years: number | null
  maintenance: string | null
  suitability: string | null
  weight_kg_m2: number | null
  swatch_hex: string | null
  colours: Shade[]
  is_sample: boolean
}

export interface Variant {
  id: string
  project_id: string
  name: string
  copied_from_id: string | null
  assignment_count: number
}

export interface AssignmentOptions {
  colour_hex?: string
  colour_name?: string
  coats?: number
  tile_size?: string
}

export interface Assignment {
  id?: string
  region_id: string | null
  side_id: string | null
  material_id: string
  options: AssignmentOptions
}

export interface Warning {
  code: string
  material?: string
}

export interface AssignmentsResponse {
  project_version: number
  assignments: Assignment[]
  warnings: Warning[]
}

export interface PurchaseRow {
  material: { slug: string; name: string; category: string; unit: string; swatch_hex: string | null }
  colour_hex: string | null
  colour_name: string | null
  tile_size: string | null
  required: { qty: number; low: number; high: number; unit: string }
  purchase_text: string
  lines: number
}

export interface QuantityLine {
  id: string
  kind: 'material' | 'accessory' | 'prep_material' | 'prep_labour'
  side: string | null
  label: string
  copied_from: string | null
  material: { name: string } | null
  working: string
  note: string | null
}

export interface Quantities {
  project_version: number
  lines: QuantityLine[]
  purchase_list: PurchaseRow[]
  warnings: Warning[]
}

export const listMaterials = () => apiFetch<Material[]>('/materials')

export const listVariants = (projectId: string) =>
  apiFetch<Variant[]>(`/projects/${projectId}/variants`)

export const createVariant = (projectId: string, name: string, copyFromId?: string) =>
  apiFetch<Variant>(`/projects/${projectId}/variants`, {
    method: 'POST',
    ...jsonBody({ name, copy_from_id: copyFromId ?? null }),
  })

export const renameVariant = (variantId: string, name: string) =>
  apiFetch<Variant>(`/variants/${variantId}`, { method: 'PATCH', ...jsonBody({ name }) })

export const deleteVariant = (variantId: string) =>
  apiFetch<void>(`/variants/${variantId}`, { method: 'DELETE' })

export const getAssignments = (variantId: string) =>
  apiFetch<AssignmentsResponse>(`/variants/${variantId}/assignments`)

export const putAssignments = (variantId: string, version: number, assignments: Assignment[]) =>
  apiFetch<AssignmentsResponse>(`/variants/${variantId}/assignments`, {
    method: 'PUT',
    ...jsonBody({
      version,
      assignments: assignments.map((a) => ({
        region_id: a.region_id,
        side_id: a.side_id,
        material_id: a.material_id,
        options: a.options,
      })),
    }),
  })

export const getQuantities = (variantId: string) =>
  apiFetch<Quantities>(`/variants/${variantId}/quantities`)
