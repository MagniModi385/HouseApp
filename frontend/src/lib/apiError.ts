import { ApiError } from '../api/client'

/** The error code to show, whatever was thrown. */
export function errorCode(error: unknown): string {
  return error instanceof ApiError ? error.error_code : 'HTTP_ERROR'
}
