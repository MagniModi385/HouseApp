import { apiFetch, jsonBody } from './client'

export type SurfaceCondition = 'new_plaster' | 'painted_good' | 'painted_peeling' | 'bare_brick'
export type DisplayUnits = 'imperial' | 'metric'
/** The weather the house has to stand up to; 'none' means not chosen (the material advice is then general). */
export type Climate = 'none' | 'coastal' | 'heavy_rain' | 'hot_dry' | 'cold'

export interface Project {
  id: string
  name: string
  storeys: number
  region_code: string
  currency: string
  display_units: DisplayUnits
  surface_condition: SurfaceCondition
  climate: Climate
  contingency_pct: number
  tax_pct_material: number
  tax_pct_labour: number
  scaffolding_mode: 'none' | 'per_m2' | 'lump_sum'
  scaffolding_rate_minor: number
  version: number
  created_at: string
  updated_at: string
}

export type ProjectChanges = Partial<
  Pick<
    Project,
    | 'name'
    | 'storeys'
    | 'display_units'
    | 'surface_condition'
    | 'climate'
    | 'contingency_pct'
    | 'tax_pct_material'
    | 'tax_pct_labour'
    | 'scaffolding_mode'
    | 'scaffolding_rate_minor'
  >
>

export const listProjects = () => apiFetch<Project[]>('/projects')

export const getProject = (id: string) => apiFetch<Project>(`/projects/${id}`)

export const createProject = (name: string) =>
  apiFetch<Project>('/projects', { method: 'POST', ...jsonBody({ name }) })

export const updateProject = (id: string, version: number, changes: ProjectChanges) =>
  apiFetch<Project>(`/projects/${id}`, {
    method: 'PATCH',
    ...jsonBody({ version, ...changes }),
  })

export const duplicateProject = (id: string) =>
  apiFetch<Project>(`/projects/${id}/duplicate`, { method: 'POST' })

export const deleteProject = (id: string) =>
  apiFetch<void>(`/projects/${id}`, { method: 'DELETE' })
