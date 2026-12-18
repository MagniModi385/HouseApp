import { apiFetch, jsonBody } from './client'
import type { CalibrationSpec, EditorPlane, EditorRegion } from '../lib/editorState'

export interface RegionsResponse {
  project_version: number
  regions: EditorRegion[]
}

export interface PlanesResponse {
  project_version: number
  planes: (EditorPlane & { image_id: string })[]
}

export interface SideInfo {
  id: string
  name: string
  mode: 'photo' | 'copy' | 'manual' | 'excluded'
  image_count: number
  copy_of_side_id: string | null
  manual_width_m: number | null
  manual_height_m: number | null
  manual_openings_m2: number | null
  project_version?: number | null
}

export interface RegionMeasure {
  id: string
  label: string
  measured: boolean
  note: string | null
  gross_m2: number | null
  openings_m2: number | null
  net_m2: number | null
  length_m: number | null
  area_m2: number | null
  area_low_m2: number | null
  area_high_m2: number | null
}

export interface TotalsEntry {
  count: number
  area_m2: number
  area_low_m2: number
  area_high_m2: number
  length_m: number
}

export interface Measurements {
  project_version: number
  sides: {
    id: string
    name: string
    mode: string
    copy_of: string | null
    planes: {
      id: string
      name: string
      status: string
      method: string | null
      uncertainty_x: number | null
      oblique: boolean
      regions: RegionMeasure[]
    }[]
    totals: Record<string, TotalsEntry>
    warnings: { code: string }[]
  }[]
  totals: Record<string, TotalsEntry>
  /** `label` is set on REGION_NOT_ON_A_WALL: what kind of outline it is. */
  warnings: { code: string; side?: string; label?: string }[]
}

export const getRegions = (imageId: string) =>
  apiFetch<RegionsResponse>(`/images/${imageId}/regions`)

export const putRegions = (imageId: string, version: number, regions: EditorRegion[]) =>
  apiFetch<RegionsResponse>(`/images/${imageId}/regions`, {
    method: 'PUT',
    ...jsonBody({
      version,
      regions: regions.map((r) => ({
        id: r.id,
        plane_id: r.plane_id,
        label: r.label,
        points: r.points,
        z_order: r.z_order,
        attributes: r.attributes,
        // only used when the outline is new: a suggestion the user accepted
        source: r.source === 'ai' ? 'ai' : 'user',
      })),
    }),
  })

export const getPlanes = (imageId: string) => apiFetch<PlanesResponse>(`/images/${imageId}/planes`)

export const putPlanes = (imageId: string, version: number, planes: EditorPlane[]) =>
  apiFetch<PlanesResponse>(`/images/${imageId}/planes`, {
    method: 'PUT',
    ...jsonBody({
      version,
      planes: planes.map((p) => ({
        id: p.id,
        name: p.name,
        side: p.side,
        corners: p.corners,
        calibration: p.calibration as CalibrationSpec | null,
      })),
    }),
  })

export const listSides = (projectId: string) => apiFetch<SideInfo[]>(`/projects/${projectId}/sides`)

export const patchSide = (
  projectId: string,
  sideId: string,
  version: number,
  changes: Partial<
    Pick<SideInfo, 'mode' | 'copy_of_side_id' | 'manual_width_m' | 'manual_height_m' | 'manual_openings_m2'>
  >,
) =>
  apiFetch<SideInfo>(`/projects/${projectId}/sides/${sideId}`, {
    method: 'PATCH',
    ...jsonBody({ version, ...changes }),
  })

export const getMeasurements = (projectId: string) =>
  apiFetch<Measurements>(`/projects/${projectId}/measurements`)
