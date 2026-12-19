import { describe, expect, it } from 'vitest'

import type { FoundPart } from '../api/segmentation'
import { newRegion } from './editorState'
import { boxIou, defaultTicks, groupParts, regionsToAdd, shapeOf } from './foundParts'
import type { Point } from './geometry'

const rect = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
]

const part = (label: FoundPart['label'], points: Point[], over: Partial<FoundPart> = {}): FoundPart => ({
  label,
  points,
  score: 0.9,
  confidence: 'likely',
  note: null,
  ...over,
})

describe('found parts', () => {
  it('ticks the sure ones and leaves the others for the person to decide', () => {
    expect(defaultTicks([part('wall', rect(0, 0, 9, 9)), part('balcony', rect(0, 0, 9, 9), { confidence: 'check' })])).toEqual([
      true,
      false,
    ])
  })

  it('ticks the wall even when it is only to check: the step cannot be finished without one', () => {
    expect(defaultTicks([part('wall', rect(0, 0, 9, 9), { confidence: 'check' })])).toEqual([true])
  })

  it('groups them as wall, windows, doors and other, leaving out empty groups', () => {
    const parts = [
      part('window', rect(0, 0, 9, 9)),
      part('wall', rect(0, 0, 9, 9)),
      part('railing', [[0, 0], [9, 9]]),
      part('window', rect(0, 0, 9, 9)),
      part('pillar', rect(0, 0, 9, 9)),
    ]
    expect(groupParts(parts)).toEqual([
      { id: 'wall', title: 'Wall', indexes: [1] },
      { id: 'window', title: 'Windows (2)', indexes: [0, 3] },
      { id: 'other', title: 'Other (2)', indexes: [2, 4] },
    ])
    expect(groupParts([part('door', rect(0, 0, 9, 9))])).toEqual([{ id: 'door', title: 'Door', indexes: [0] }])
    expect(groupParts([])).toEqual([])
  })

  it('measures the overlap of two boxes, whatever the shape inside', () => {
    expect(boxIou(rect(0, 0, 10, 10), rect(0, 0, 10, 10))).toBe(1)
    expect(boxIou(rect(0, 0, 10, 10), rect(20, 20, 30, 30))).toBe(0)
    expect(boxIou(rect(0, 0, 10, 10), rect(5, 0, 15, 10))).toBeCloseTo(1 / 3)
    expect(boxIou(rect(0, 0, 10, 10), [[0, 5], [10, 5]])).toBeGreaterThan(0) // a line still compares
  })

  it('keeps the points inside the photo and drops what is too small to be an outline', () => {
    expect(shapeOf(part('window', rect(-5, -5, 50, 2000)), 100, 100)).toEqual(rect(0, 0, 50, 100))
    expect(shapeOf(part('window', [[1, 1], [2, 2]]), 100, 100)).toBeNull()
    expect(shapeOf(part('window', [[5, 5], [5, 5], [5, 5]]), 100, 100)).toBeNull()
  })

  it('draws a railing as the line between the two ends of its outline', () => {
    const ring: Point[] = [[10, 50], [90, 52], [90, 58], [10, 56]]
    const line = shapeOf(part('railing', ring), 100, 100)!
    expect(line).toHaveLength(2)
    expect(line.flat().sort()).toEqual([[10, 50], [90, 58]].flat().sort())
  })

  describe('what is added', () => {
    const parts = [
      part('window', rect(10, 10, 50, 50)),
      part('wall', rect(0, 0, 200, 200)),
      part('door', rect(100, 100, 150, 190), { confidence: 'check' }),
    ]

    it('adds only the ticked ones, as outlines from the app, the wall first', () => {
      const { regions, skipped } = regionsToAdd(parts, [true, true, false], [], 300, 300)
      expect(skipped).toBe(0)
      expect(regions.map((r) => r.label)).toEqual(['wall', 'window'])
      expect(regions.every((r) => r.source === 'ai')).toBe(true)
      expect(regions[1].attributes).toEqual({ treat_as_opening: true })
      expect(regions.map((r) => r.z_order)).toEqual([0, 1])
    })

    it('stacks the new ones above the outlines already there', () => {
      const existing = [newRegion('wall', rect(500, 500, 600, 600), 4)]
      const { regions } = regionsToAdd(parts, [true, false, false], existing, 300, 300)
      expect(regions[0].z_order).toBe(5)
    })

    it('skips a part where the same label is already outlined, but not another label', () => {
      const same = newRegion('window', rect(12, 12, 52, 52), 0)
      expect(regionsToAdd(parts, [true, false, false], [same], 300, 300)).toMatchObject({ regions: [], skipped: 1 })
      const other = newRegion('door', rect(12, 12, 52, 52), 0)
      expect(regionsToAdd(parts, [true, false, false], [other], 300, 300).regions).toHaveLength(1)
      const far = newRegion('window', rect(60, 60, 99, 99), 0)
      expect(regionsToAdd(parts, [true, false, false], [far], 300, 300).regions).toHaveLength(1)
    })

    it('skips a second copy inside the same answer', () => {
      const twice = [part('window', rect(10, 10, 50, 50)), part('window', rect(11, 10, 51, 50))]
      expect(regionsToAdd(twice, [true, true], [], 300, 300)).toMatchObject({ skipped: 1 })
    })
  })
})
