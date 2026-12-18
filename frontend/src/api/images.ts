import { ApiError, apiFetch, jsonBody, refreshSession } from './client'
import { useAuthStore } from '../store/authStore'

export type ImageStatus =
  | 'checking'
  | 'accepted'
  | 'accepted_with_warnings'
  | 'rejected'
  | 'check_pending'

export type SideName = 'front' | 'left' | 'right' | 'rear'
export const SIDE_NAMES: SideName[] = ['front', 'left', 'right', 'rear']

export interface ImageCheck {
  warnings?: string[]
  rejections?: string[]
  pending_reason?: string | null
  building_type?: string | null
  storeys_visible?: number | null
}

export interface ImageItem {
  id: string
  project_id: string
  side: SideName | null
  filename: string
  status: ImageStatus
  width: number
  height: number
  check: ImageCheck
  created_at: string
  urls: { thumb: string; working: string; original: string | null }
}

export interface UploadResponse {
  image: ImageItem
  job_id: string
}

export const listImages = (projectId: string) =>
  apiFetch<ImageItem[]>(`/projects/${projectId}/images`)

export const tagImage = (imageId: string, side: SideName | null) =>
  apiFetch<ImageItem>(`/images/${imageId}`, { method: 'PATCH', ...jsonBody({ side }) })

export const deleteImage = (imageId: string) =>
  apiFetch<void>(`/images/${imageId}`, { method: 'DELETE' })

export const recheckImage = (imageId: string) =>
  apiFetch<UploadResponse>(`/images/${imageId}/recheck`, { method: 'POST' })

const NETWORK_RETRIES = 2
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function sendOnce(
  projectId: string,
  file: Blob,
  filename: string,
  side: SideName | null,
  onProgress?: (fraction: number) => void,
): Promise<UploadResponse> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `/api/v1/projects/${projectId}/images`)
    xhr.withCredentials = true
    const token = useAuthStore.getState().accessToken
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total)
    }
    xhr.onerror = () =>
      reject(
        new ApiError(0, {
          error_code: 'NETWORK_ERROR',
          message: 'Could not reach the server. Check your connection and try again.',
        }),
      )
    xhr.onload = () => {
      let body: Record<string, unknown> = {}
      try {
        body = JSON.parse(xhr.responseText || '{}')
      } catch {
        body = {}
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(body as unknown as UploadResponse)
      } else {
        reject(
          new ApiError(xhr.status, {
            error_code: String(body.error_code ?? 'HTTP_ERROR'),
            message: String(body.message ?? `Request failed (${xhr.status})`),
            details: body.details,
          }),
        )
      }
    }
    const form = new FormData()
    form.append('file', file, filename)
    if (side) form.append('side', side)
    xhr.send(form)
  })
}

/** Upload one photo with progress. Retries a dropped connection and an expired session. */
export async function uploadImage(
  projectId: string,
  file: Blob,
  filename: string,
  side: SideName | null,
  onProgress?: (fraction: number) => void,
): Promise<UploadResponse> {
  let refreshed = false
  for (let attempt = 0; ; attempt++) {
    try {
      return await sendOnce(projectId, file, filename, side, onProgress)
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
      if (error.error_code === 'NETWORK_ERROR' && attempt < NETWORK_RETRIES) {
        await sleep(1000 * (attempt + 1))
        continue
      }
      const sessionEnded =
        error.status === 401 &&
        ['TOKEN_EXPIRED', 'TOKEN_INVALID', 'NOT_AUTHENTICATED'].includes(error.error_code)
      if (sessionEnded && !refreshed && (await refreshSession())) {
        refreshed = true
        continue
      }
      throw error
    }
  }
}
