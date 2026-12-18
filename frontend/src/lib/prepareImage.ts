export const MAX_LONG_SIDE = 2048
const KEEP_AS_IS_BYTES = 2.5 * 1024 * 1024

/**
 * Make a photo lighter before it is sent (plan P3.1): upright, at most 2048 px on the long
 * side, JPEG. If the browser can't decode the file (for example HEIC in most browsers) the
 * original is sent and the server converts it.
 */
export async function prepareImage(file: File): Promise<Blob> {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return file
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const longSide = Math.max(bitmap.width, bitmap.height)
    const scale = Math.min(1, MAX_LONG_SIDE / longSide)
    // Already small enough: keep the original bytes (and their metadata) untouched.
    if (scale === 1 && file.size <= KEEP_AS_IS_BYTES) {
      bitmap.close()
      return file
    }
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const context = canvas.getContext('2d')
    if (!context) {
      bitmap.close()
      return file
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.9),
    )
    return blob ?? file
  } catch {
    return file
  }
}
