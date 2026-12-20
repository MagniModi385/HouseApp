import type { FoundPart } from '../api/segmentation'
import { newRegion, type EditorRegion } from './editorState'
import { distance, labelInfo, minPoints, type Point } from './geometry'

/** Two outlines of the same part that overlap by more than this (box over box) are the same outline. */
export const DUPLICATE_IOU = 0.5

export interface PartGroup {
  id: 'wall' | 'window' | 'door' | 'gate' | 'balcony' | 'pillar' | 'railing' | 'roof' | 'roof_edge' | 'parapet' | 'other'
  /** The heading, with the count when there is more than one ("Windows (3)"). */
  title: string
  /** Positions in the list of found parts. */
  indexes: number[]
}

/** The groups after wall, windows and doors, in the order the list shows them. Each heading always carries its count. */
const EXTRA_GROUPS = [
  { id: 'gate', title: 'Gates' },
  { id: 'balcony', title: 'Balconies' },
  { id: 'pillar', title: 'Pillars and columns' },
  { id: 'railing', title: 'Railings' },
  { id: 'roof', title: 'Roofs' },
  { id: 'roof_edge', title: 'Roof edges' },
  { id: 'parapet', title: 'Parapets' },
] as const

/**
 * The ticks a fresh answer starts with: sure ones on, "check this one" off. The wall is always on
 * (step 3 cannot be finished without one, and its hint says what to trim).
 */
export const defaultTicks = (parts: FoundPart[]): boolean[] =>
  parts.map((p) => p.confidence === 'likely' || p.label === 'wall')

/**
 * The parts grouped for the list: Wall, Windows (n), Doors (n), then Gates, Balconies, Pillars and columns, Railings,
 * Roof edges and Parapets (each with its count), then anything else. Empty groups are left out.
 */
export function groupParts(parts: FoundPart[]): PartGroup[] {
  const at = (test: (p: FoundPart) => boolean) =>
    parts.flatMap((p, i) => (test(p) ? [i] : []))
  const walls = at((p) => p.label === 'wall')
  const windows = at((p) => p.label === 'window')
  const doors = at((p) => p.label === 'door')
  const named = new Set<string>(['wall', 'window', 'door', ...EXTRA_GROUPS.map((g) => g.id)])
  const other = at((p) => !named.has(p.label))
  const groups: PartGroup[] = [
    { id: 'wall', title: walls.length > 1 ? `Walls (${walls.length})` : 'Wall', indexes: walls },
    { id: 'window', title: windows.length === 1 ? 'Window' : `Windows (${windows.length})`, indexes: windows },
    { id: 'door', title: doors.length === 1 ? 'Door' : `Doors (${doors.length})`, indexes: doors },
    ...EXTRA_GROUPS.map((g) => {
      const indexes = at((p) => p.label === g.id)
      return { id: g.id, title: `${g.title} (${indexes.length})`, indexes }
    }),
    { id: 'other', title: `Other (${other.length})`, indexes: other },
  ]
  return groups.filter((g) => g.indexes.length > 0)
}

const clamp = (n: number, max: number) => Math.min(Math.max(n, 0), max)

/** The longest straight run between two points of a ring (a railing is a line, the service answers a ring). */
function widestPair(points: Point[]): [Point, Point] {
  let best: [Point, Point] = [points[0], points[points.length - 1]]
  let far = -1
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const d = distance(points[i], points[j])
      if (d > far) {
        far = d
        best = [points[i], points[j]]
      }
    }
  }
  return best
}

/**
 * The points a found part becomes as an outline, inside the photo. A railing or a roof edge is a line in the app:
 * when the service sends it as a line (`geometry_type: 'polyline'`) the open line is kept as it is; when an older
 * answer sends a polygon, the two farthest points of it are used. Returns null when there is too little left to be
 * an outline.
 */
export function shapeOf(part: FoundPart, width: number, height: number): Point[] | null {
  const inside = part.points.map(([x, y]) => [clamp(x, width), clamp(y, height)] as Point)
  const info = labelInfo(part.label)
  // `geometry_type` only matters for a part that is a line in the app: a wall, a gate and the like stay closed shapes
  const sentAsLine = part.geometry_type === 'polyline'
  const points = info.kind === 'polyline' && inside.length > 2 && !sentAsLine ? widestPair(inside) : inside
  if (points.length < minPoints(info.kind)) return null
  if (info.kind === 'polygon' && boxOf(points).area === 0) return null
  return points
}

function boxOf(points: Point[]) {
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  const x0 = Math.min(...xs)
  const y0 = Math.min(...ys)
  const x1 = Math.max(...xs)
  const y1 = Math.max(...ys)
  return { x0, y0, x1, y1, area: (x1 - x0) * (y1 - y0) }
}

/** Box-over-box overlap, 0 to 1. A line (zero-width box) is given one pixel of width so it can be compared. */
export function boxIou(a: Point[], b: Point[]): number {
  const grow = (box: ReturnType<typeof boxOf>) => ({
    ...box,
    x1: Math.max(box.x1, box.x0 + 1),
    y1: Math.max(box.y1, box.y0 + 1),
  })
  const p = grow(boxOf(a))
  const q = grow(boxOf(b))
  const w = Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0)
  const h = Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0)
  if (w <= 0 || h <= 0) return 0
  const inter = w * h
  const union = (p.x1 - p.x0) * (p.y1 - p.y0) + (q.x1 - q.x0) * (q.y1 - q.y0) - inter
  return union > 0 ? inter / union : 0
}

/**
 * The shape two outlines are compared by. A line has no width, so its box is padded a little (a few pixels, more for a
 * long line): two lines along the same edge, a few pixels apart, are the same one.
 */
function comparable(points: Point[], label: string): Point[] {
  if (labelInfo(label).kind !== 'polyline' || points.length === 0) return points
  const { x0, y0, x1, y1 } = boxOf(points)
  const pad = Math.max(4, 0.03 * Math.max(x1 - x0, y1 - y0))
  return [
    [x0 - pad, y0 - pad],
    [x1 + pad, y0 - pad],
    [x1 + pad, y1 + pad],
    [x0 - pad, y1 + pad],
  ]
}

export interface PartsToAdd {
  regions: EditorRegion[]
  /** Ticked, but the same part is already outlined (or the shape is unusable): left out. */
  skipped: number
}

/**
 * The outlines to add for the ticked parts. A part is left out when an outline of the same label already covers it
 * (boxes overlap by more than half), so pressing the button twice, or after drawing by hand, adds nothing twice.
 * The wall goes first so the windows and doors are drawn over it.
 */
export function regionsToAdd(
  parts: FoundPart[],
  ticked: boolean[],
  existing: EditorRegion[],
  width: number,
  height: number,
): PartsToAdd {
  const top = existing.reduce((max, r) => Math.max(max, r.z_order), -1) + 1
  const chosen = parts
    .map((part, i) => ({ part, i }))
    .filter(({ i }) => ticked[i])
    .sort((a, b) => Number(b.part.label === 'wall') - Number(a.part.label === 'wall') || a.i - b.i)

  const regions: EditorRegion[] = []
  let skipped = 0
  for (const { part } of chosen) {
    const shape = shapeOf(part, width, height)
    const mine = comparable(shape ?? [], part.label)
    const same = (r: EditorRegion) => r.label === part.label && boxIou(comparable(r.points, r.label), mine) > DUPLICATE_IOU
    if (!shape || existing.some(same) || regions.some(same)) {
      skipped += 1
      continue
    }
    regions.push(newRegion(part.label, shape, top + regions.length, 'ai'))
  }
  return { regions, skipped }
}
