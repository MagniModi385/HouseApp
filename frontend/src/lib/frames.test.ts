import { describe, expect, it } from 'vitest'

import { newPlane, newRegion, type EditorPlane, type EditorRegion } from './editorState'
import {
  boundingBox,
  doorOnWall,
  frameCorners,
  frameIsGuess,
  isValidFrame,
  newFramesForWalls,
  orderCorners,
  pointInPolygon,
  wallBody,
  wallsWithoutFrame,
} from './frames'
import type { Point } from './geometry'

const wall = (points: Point[], over: Partial<EditorRegion> = {}): EditorRegion => ({
  ...newRegion('wall', points, 0),
  ...over,
})

describe('frameCorners', () => {
  it('uses the four points of a four-point outline as they are', () => {
    const outline: Point[] = [[150, 200], [850, 190], [860, 900], [140, 910]]
    expect(frameCorners(outline)).toEqual(outline)
  })

  it('orders a four-point outline that was drawn from another corner or the other way round', () => {
    const counterClockwise: Point[] = [[150, 200], [140, 910], [860, 900], [850, 190]]
    expect(frameCorners(counterClockwise)).toEqual([[150, 200], [850, 190], [860, 900], [140, 910]])
  })

  // a wall with a roof peak above it and steps below it, as a person (or the finder) outlines it
  const withRoofAndSteps: Point[] = [[100, 300], [500, 100], [900, 300], [900, 800], [600, 800], [500, 900], [400, 800], [100, 800]]

  it('leaves the roof peak and the steps out of the frame of an outline that includes them', () => {
    const corners = frameCorners(withRoofAndSteps)
    expect(isValidFrame(corners)).toBe(true)
    const [tl, tr, br, bl] = corners
    // the top is where the roof has widened to the eaves, not the peak at y = 100
    expect(tl[1]).toBeGreaterThan(260)
    expect(tl[1]).toBeLessThan(320)
    // the bottom is the wall's base, not the point of the steps at y = 900
    expect(bl[1]).toBeGreaterThan(780)
    expect(bl[1]).toBeLessThan(820)
    // the sides are the wall's sides
    expect(tl[0]).toBeLessThan(150)
    expect(tr[0]).toBeGreaterThan(850)
    expect(bl[0]).toBeCloseTo(100, -1)
    expect(br[0]).toBeCloseTo(900, -1)
  })

  it('finds the body of the wall, and nothing in a shape that is all point', () => {
    expect(wallBody(withRoofAndSteps)).not.toBeNull()
    expect(wallBody([[0, 0], [100, 0], [50, 100]])).toBeNull() // a triangle has no body
  })

  it('knows when a frame is only a guess', () => {
    expect(frameIsGuess([[0, 0], [1, 0], [1, 1], [0, 1]])).toBe(false)
    expect(frameIsGuess(withRoofAndSteps)).toBe(true)
  })

  it('falls back to the box around the outline when the extremes do not make a proper shape', () => {
    // a triangle: one point is the extreme for two corners
    const triangle: Point[] = [[100, 100], [500, 100], [300, 500]]
    expect(frameCorners(triangle)).toEqual(boundingBox(triangle))
    // five points in a line
    const line: Point[] = [[0, 0], [10, 10], [20, 20], [30, 30], [40, 40]]
    expect(frameCorners(line)).toEqual(boundingBox(line))
  })

  it('falls back to the box for a four-point outline that crosses itself', () => {
    const bowtie: Point[] = [[100, 100], [500, 500], [500, 100], [100, 500]]
    const corners = frameCorners(bowtie)
    expect(isValidFrame(corners)).toBe(true)
  })
})

describe('orderCorners', () => {
  it('puts the corners in the order top-left, top-right, bottom-right, bottom-left', () => {
    expect(orderCorners([[10, 90], [90, 10], [10, 10], [90, 90]])).toEqual([[10, 10], [90, 10], [90, 90], [10, 90]])
  })
})

describe('new frames for wall outlines', () => {
  const frame = (over: Partial<EditorPlane> = {}): EditorPlane => ({ ...newPlane([[0, 0], [100, 0], [100, 100], [0, 100]], 'front', 1), ...over })

  it('makes one frame for each wall outline that is on no frame, named Wall 1, Wall 2', () => {
    const a = wall([[100, 100], [500, 100], [500, 400], [100, 400]])
    const b = wall([[600, 100], [900, 100], [900, 400], [600, 400]])
    const window = { ...newRegion('window', [[200, 200], [300, 200], [300, 300]], 1) }
    const made = newFramesForWalls([a, b, window], [], 'left')
    expect(made.map((p) => p.name)).toEqual(['Wall 1', 'Wall 2'])
    expect(made.every((p) => p.side === 'left' && p.calibration === null)).toBe(true)
    expect(made[0].corners).toEqual(a.points)
  })

  it('leaves the frames that are there alone and does not repeat a name', () => {
    const own = frame({ id: 'own', name: 'Wall 1' })
    const held = wall([[10, 10], [90, 10], [90, 90], [10, 90]], { plane_id: 'own' })
    const loose = wall([[300, 300], [500, 300], [500, 500], [300, 500]])
    expect(wallsWithoutFrame([held, loose], [own])).toEqual([loose])
    const made = newFramesForWalls([held, loose], [own], 'front')
    expect(made).toHaveLength(1)
    expect(made[0].name).toBe('Wall 2')
  })

  it('counts an outline whose frame is gone as having none', () => {
    const orphan = wall([[300, 300], [500, 300], [500, 500], [300, 500]], { plane_id: 'deleted' })
    expect(wallsWithoutFrame([orphan], [])).toEqual([orphan])
  })

  it('makes nothing when every wall is on a frame or when there are no walls', () => {
    expect(newFramesForWalls([], [], 'front')).toEqual([])
    const own = frame({ id: 'own' })
    expect(newFramesForWalls([wall([[1, 1], [9, 1], [9, 9]], { plane_id: 'own' })], [own], 'front')).toEqual([])
  })
})

describe('doorOnWall', () => {
  const plane = newPlane([[100, 100], [900, 100], [900, 800], [100, 800]], 'front', 1)
  const door = (points: Point[], plane_id: string | null = null) => ({ ...newRegion('door', points, 1), plane_id })

  it('finds a door the server put on the wall, or one whose middle is inside the frame', () => {
    const on = door([[0, 0], [10, 0], [10, 10]], plane.id)
    expect(doorOnWall([on], plane)).toBe(on)
    const inside = door([[200, 500], [260, 500], [260, 700], [200, 700]])
    expect(doorOnWall([inside], plane)).toBe(inside)
  })

  it('finds no door when it is outside the wall, on another wall, or there is none', () => {
    expect(doorOnWall([door([[950, 850], [990, 850], [990, 890], [950, 890]])], plane)).toBeNull()
    expect(doorOnWall([door([[200, 500], [260, 500], [260, 700]], 'other')], plane)).toBeNull()
    expect(doorOnWall([], plane)).toBeNull()
  })
})

describe('pointInPolygon', () => {
  it('tells inside from outside', () => {
    const square: Point[] = [[0, 0], [10, 0], [10, 10], [0, 10]]
    expect(pointInPolygon([5, 5], square)).toBe(true)
    expect(pointInPolygon([15, 5], square)).toBe(false)
  })
})
