import { newPlane, type EditorPlane, type EditorRegion } from './editorState'
import type { Point } from './geometry'

/** The smallest wall frame the server accepts, in square pixels (backend MIN_PLANE_AREA_PX). */
const MIN_FRAME_AREA_PX = 100

/** Top-left, top-right, bottom-right, bottom-left, whatever order the points came in. */
export function orderCorners(points: Point[]): Point[] {
  const sum = (p: Point) => p[0] + p[1]
  const diff = (p: Point) => p[0] - p[1]
  const pick = (score: (p: Point) => number, sign: 1 | -1) =>
    points.reduce((best, p) => (sign * score(p) < sign * score(best) ? p : best), points[0])
  return [pick(sum, 1), pick(diff, -1), pick(sum, -1), pick(diff, 1)]
}

const cross = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])

const polygonArea = (points: Point[]) =>
  Math.abs(points.reduce((sum, p, i) => sum + p[0] * points[(i + 1) % points.length][1] - points[(i + 1) % points.length][0] * p[1], 0)) / 2

/** Four different corners that make a four-sided shape with no twist, and are not tiny. */
export function isValidFrame(corners: Point[]): boolean {
  if (corners.length !== 4) return false
  if (new Set(corners.map((p) => `${p[0]},${p[1]}`)).size < 4) return false
  const turns = corners.map((_, i) => cross(corners[i], corners[(i + 1) % 4], corners[(i + 2) % 4]))
  return turns.every((t) => t > 0) && polygonArea(corners) >= MIN_FRAME_AREA_PX
}

/** The smallest upright rectangle around the points. */
export function boundingBox(points: Point[]): Point[] {
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ]
}

/** Where a horizontal line at height `y` enters and leaves the outline (its outermost crossings). */
function rowSpan(points: Point[], y: number): [number, number] | null {
  let left = Infinity
  let right = -Infinity
  for (let i = 0; i < points.length; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
      const x = a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])
      left = Math.min(left, x)
      right = Math.max(right, x)
    }
  }
  return right >= left ? [left, right] : null
}

const FULL_WIDTH = 0.95 // a row is "the wall" once the outline is this wide, compared with its widest row
const SAMPLES = 48

/**
 * The wall proper inside an outline that also holds a roof, steps or a bay: the part of the outline
 * that is nearly as wide as it ever gets. Its top is where the roof has widened to the eaves and its
 * bottom is where the steps start to narrow it again; its sides are the outline's own sides at those
 * rows. Null when the outline has no such body.
 */
export function wallBody(outline: Point[]): Point[] | null {
  const ys = outline.map((p) => p[1])
  const top = Math.min(...ys)
  const height = Math.max(...ys) - top
  if (!(height > 0)) return null
  const rows: { y: number; left: number; right: number }[] = []
  for (let i = 0; i < SAMPLES; i++) {
    const y = top + ((i + 0.5) / SAMPLES) * height
    const span = rowSpan(outline, y)
    if (span) rows.push({ y, left: span[0], right: span[1] })
  }
  const widest = Math.max(...rows.map((r) => r.right - r.left), 0)
  const full = rows.filter((r) => r.right - r.left >= FULL_WIDTH * widest)
  if (full.length < 2) return null
  const first = full[0]
  const last = full[full.length - 1]
  if (last.y - first.y < 0.2 * height) return null
  return [
    [first.left, first.y],
    [first.right, first.y],
    [last.right, last.y],
    [last.left, last.y],
  ]
}

/** Whether the frame for this outline is a guess (anything but four corners the person gave). */
export const frameIsGuess = (outline: Point[]): boolean => outline.length !== 4

/**
 * The four corners of the wall frame for a wall outline. An outline with four points uses them. Any
 * other outline (one that includes the roof or the steps) uses the body of the wall inside it; when
 * it has none, its extreme points; when those do not make a proper four-sided shape either, the
 * box around the outline.
 */
export function frameCorners(outline: Point[]): Point[] {
  if (outline.length < 3) return outline.length > 0 ? boundingBox(outline) : []
  const ordered = orderCorners(outline)
  if (outline.length === 4) {
    const given = outline.map((p) => [p[0], p[1]] as Point)
    if (isValidFrame(given)) return given
    return isValidFrame(ordered) ? ordered : boundingBox(outline)
  }
  const body = wallBody(outline)
  if (body && isValidFrame(body)) return body
  return isValidFrame(ordered) ? ordered : boundingBox(outline)
}

const onAFrame = (region: EditorRegion, planes: EditorPlane[]) =>
  region.plane_id !== null && planes.some((p) => p.id === region.plane_id)

/** The wall outlines that no wall frame holds yet. */
export function wallsWithoutFrame(regions: EditorRegion[], planes: EditorPlane[]): EditorRegion[] {
  return regions.filter((r) => r.label === 'wall' && !onAFrame(r, planes))
}

/** The next free name, "Wall 1", "Wall 2" and so on. */
function nextName(taken: Set<string>, from: number): { name: string; n: number } {
  let n = from
  while (taken.has(`Wall ${n}`)) n += 1
  return { name: `Wall ${n}`, n }
}

/**
 * One new frame for each wall outline that is not on a frame yet, named "Wall 1", "Wall 2"... The
 * frames already there are left alone. `side` is the side of the house the photo shows.
 */
export function newFramesForWalls(
  regions: EditorRegion[],
  planes: EditorPlane[],
  side: string | null,
): EditorPlane[] {
  const taken = new Set(planes.map((p) => p.name))
  const made: EditorPlane[] = []
  let from = planes.length + 1
  for (const wall of wallsWithoutFrame(regions, planes)) {
    const { name, n } = nextName(taken, from)
    taken.add(name)
    from = n + 1
    const frame = newPlane(frameCorners(wall.points), side, n)
    made.push({ ...frame, name })
  }
  return made
}

/** Whether a point lies inside a polygon (even-odd rule). */
export function pointInPolygon(point: Point, polygon: Point[]): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]
    const [xj, yj] = polygon[j]
    if (yi > point[1] !== yj > point[1] && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi) {
      inside = !inside
    }
  }
  return inside
}

/** The door outlined on this wall: the one the server put on it, or one whose middle is inside its frame. */
export function doorOnWall(regions: EditorRegion[], plane: EditorPlane): EditorRegion | null {
  const doors = regions.filter((r) => r.label === 'door')
  const middle = (r: EditorRegion): Point => {
    const box = boundingBox(r.points)
    return [(box[0][0] + box[2][0]) / 2, (box[0][1] + box[2][1]) / 2]
  }
  return (
    doors.find((r) => r.plane_id === plane.id) ??
    doors.find((r) => r.plane_id === null && pointInPolygon(middle(r), plane.corners)) ??
    null
  )
}
