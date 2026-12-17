import { apiFetch } from './client'

export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'

export interface Job {
  id: string
  type: string
  status: JobStatus
  attempts: number
  result: Record<string, unknown> | null
  error_code: string | null
  error_message: string | null
  created_at: string
  updated_at: string
}

export function fetchJob(jobId: string): Promise<Job> {
  return apiFetch<Job>(`/jobs/${jobId}`)
}

export function cancelJob(jobId: string): Promise<Job> {
  return apiFetch<Job>(`/jobs/${jobId}/cancel`, { method: 'POST' })
}
