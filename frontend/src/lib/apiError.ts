import { ApiError } from '../api/client'

/** The numbers that came with an error (for example the size of a photo that was too small), if any. */
export function errorDetails(error: unknown): Record<string, unknown> | null {
  if (error instanceof ApiError && error.details && typeof error.details === 'object' && !Array.isArray(error.details)) {
    return error.details as Record<string, unknown>
  }
  return null
}

/** The error code to show, whatever was thrown. */
export function errorCode(error: unknown): string {
  return error instanceof ApiError ? error.error_code : 'HTTP_ERROR'
}
