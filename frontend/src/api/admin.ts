import { apiFetch, jsonBody } from './client'

export interface AdminSettings {
  values: {
    ai_daily_budget_usd: number
    ai_user_daily_quota: number
    ai_max_concurrent_per_user: number
    ai_enabled: boolean
    reject_other_buildings: boolean
  }
  defaults: AdminSettings['values']
  saved: string[]
}

export const getAdminSettings = () => apiFetch<AdminSettings>('/admin/settings')

export const saveAdminSettings = (changes: Partial<AdminSettings['values']>) =>
  apiFetch<AdminSettings>('/admin/settings', { method: 'PUT', ...jsonBody(changes) })
