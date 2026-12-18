import type { Point } from './geometry'

/** An SVG path for a closed shape (polygon) or an open line (polyline). */
export function pathOf(points: Point[], closed: boolean): string {
  if (points.length === 0) return ''
  const body = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${round(x)} ${round(y)}`).join(' ')
  return closed ? `${body} Z` : body
}

const round = (n: number) => Math.round(n * 10) / 10

/** The middle of a shape's corners: good enough to put a label on it. */
export function centroid(points: Point[]): Point {
  if (points.length === 0) return [0, 0]
  const sum = points.reduce<Point>((acc, [x, y]) => [acc[0] + x, acc[1] + y], [0, 0])
  return [sum[0] / points.length, sum[1] / points.length]
}

/** Ray casting: is the point inside the polygon? */
export function pointInPolygon([x, y]: Point, polygon: Point[]): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]
    const [xj, yj] = polygon[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/**
 * A wall's path with its openings (windows, doors, a tree in front) cut out, so the colour is not
 * laid over them. An opening counts when its middle lies inside the wall; the even-odd fill rule
 * turns the extra shapes into holes.
 */
export function pathWithHoles(shape: Point[], openings: Point[][]): string {
  const holes = openings.filter((o) => o.length >= 3 && pointInPolygon(centroid(o), shape))
  return [pathOf(shape, true), ...holes.map((h) => pathOf(h, true))].join(' ')
}
