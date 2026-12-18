import type { EditorPlane } from './editorState'

/** What is missing from a wall's scale, in plain words, or null when it is complete. */
export function calibrationProblem(plane: EditorPlane): string | null {
  const c = plane.calibration
  if (!c) return null
  const refs = c.references ?? []
  if (c.method === 'A' && !(c.width_m && c.height_m)) {
    return `${plane.name}: type the wall's real width and height.`
  }
  if (c.method === 'C' && refs.length < 1) return `${plane.name}: mark one length on the wall.`
  if (c.method === 'B-measured' || c.method === 'B-default') {
    if (!refs.some((r) => r.axis === 'horizontal') || !refs.some((r) => r.axis === 'vertical')) {
      return `${plane.name}: mark one length across and one length up.`
    }
  }
  if (refs.some((r) => !(r.length_m > 0))) {
    return `${plane.name}: type the real length of each line you marked.`
  }
  return null
}
