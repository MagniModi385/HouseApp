import { apiFetch } from './client'

export interface Report {
  id: string
  variant_id: string
  variant_name: string
  job_id: string | null
  status: 'queued' | 'running' | 'succeeded' | 'failed'
  size_bytes: number | null
  error_code: string | null
  created_at: string
}

export const listReports = (projectId: string) => apiFetch<Report[]>(`/projects/${projectId}/reports`)

export const makeReport = (variantId: string) =>
  apiFetch<Report>(`/variants/${variantId}/report`, { method: 'POST' })

export const reportLink = (reportId: string) =>
  apiFetch<{ url: string; filename: string }>(`/reports/${reportId}/download`)
