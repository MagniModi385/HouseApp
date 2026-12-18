import { apiFetch, jsonBody } from './client'

export type Light = 'left' | 'right'

export interface RenderInfo {
  id: string
  variant_id: string
  image_id: string
  job_id: string | null
  light: Light
  status: 'queued' | 'running' | 'succeeded' | 'failed'
  url: string | null
  stale: boolean
  warnings: { code: string }[]
  error_code: string | null
  seconds: number | null
}

export interface PhotoPreview {
  image_id: string
  filename: string
  side: string | null
  original_url: string
  has_materials: boolean
  render: RenderInfo | null
}

export const listPreviews = (variantId: string, light: Light) =>
  apiFetch<PhotoPreview[]>(`/variants/${variantId}/renders?light=${light}`)

export const requestPreviews = (variantId: string, light: Light) =>
  apiFetch<PhotoPreview[]>(`/variants/${variantId}/renders`, {
    method: 'POST',
    ...jsonBody({ light }),
  })
