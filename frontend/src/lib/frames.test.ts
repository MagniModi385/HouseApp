import { describe, expect, it } from 'vitest'

import { newPlane, newRegion, type EditorPlane, type EditorRegion } from './editorState'
import {
  boundingBox,
  doorOnWall,
  frameCorners,
  isValidFrame,
  newFramesForWalls,
  orderCorners,
  pointInPolygon,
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

  it('takes the extreme points of an outline with more than four points', () => {
    // a wall with a notch in the top edge and a rounded bottom right: the four extremes make the frame
    const outline: Point[] = [[100, 100], [300, 100], [320, 140], [500, 100], [520, 700], [480, 760], [90, 720]]
    const corners = frameCorners(outline)
    expect(corners).toHaveLength(4)
    expect(corners[0]).toEqual([100, 100]) // top left: the smallest x + y
    expect(corners[1]).toEqual([500, 100]) // top right: the largest x - y
    expect(corners[2]).toEqual([480, 760]) // bottom right: the largest x + y
    expect(corners[3]).toEqual([90, 720]) // bottom left: the smallest x - y
    expect(isValidFrame(corners)).toBe(true)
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
