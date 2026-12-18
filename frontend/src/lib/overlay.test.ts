import { describe, expect, it } from 'vitest'

import type { Point } from './geometry'
import { centroid, pathOf, pathWithHoles, pointInPolygon } from './overlay'

const square = (x: number, y: number, size: number): Point[] => [
  [x, y],
  [x + size, y],
  [x + size, y + size],
  [x, y + size],
]

describe('overlay shapes', () => {
  it('draws a closed shape and an open line', () => {
    expect(pathOf(square(0, 0, 10), true)).toBe('M0 0 L10 0 L10 10 L0 10 Z')
    expect(pathOf([[0, 0], [5.55, 5]], false)).toBe('M0 0 L5.6 5')
    expect(pathOf([], true)).toBe('')
  })

  it('finds the middle and what is inside', () => {
    expect(centroid(square(0, 0, 10))).toEqual([5, 5])
    expect(pointInPolygon([5, 5], square(0, 0, 10))).toBe(true)
    expect(pointInPolygon([15, 5], square(0, 0, 10))).toBe(false)
  })

  it('cuts out the openings that sit on the wall and ignores the ones that do not', () => {
    const wall = square(0, 0, 100)
    const onWall = square(20, 20, 10)
    const elsewhere = square(200, 200, 10)
    const path = pathWithHoles(wall, [onWall, elsewhere])
    expect(path.match(/Z/g)).toHaveLength(2)
    expect(path).toContain('M20 20')
    expect(path).not.toContain('M200 200')
  })
})
