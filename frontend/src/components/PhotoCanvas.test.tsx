import Konva from 'konva'
import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { EditorPlane, EditorRegion } from '../lib/editorState'
import type { Point } from '../lib/geometry'
import { resetAfterEachTest } from '../test/hooks'
import { PhotoCanvas } from './PhotoCanvas'

resetAfterEachTest()

const wall: EditorRegion = {
  id: 'r1',
  label: 'wall',
  geometry_type: 'polygon',
  points: [[100, 100], [500, 100], [500, 400], [100, 400]],
  z_order: 0,
  plane_id: null,
  attributes: {},
}
const rail: EditorRegion = {
  id: 'r2',
  label: 'railing',
  geometry_type: 'polyline',
  points: [[150, 300], [450, 300]],
  z_order: 1,
  plane_id: null,
  attributes: { height_m: 1 },
}
const plane: EditorPlane = {
  id: 'p1',
  name: 'Wall 1',
  side: 'front',
  corners: [[100, 100], [500, 100], [500, 400], [100, 400]],
  calibration: {
    method: 'B-measured',
    references: [{ p1: [120, 380], p2: [220, 380], axis: 'horizontal', length_m: 1 }],
  },
}

function handlers() {
  return {
    onSelectRegion: vi.fn(),
    onSelectPlane: vi.fn(),
    onDraftAdd: vi.fn(),
    onDraftFinish: vi.fn(),
    onRegionPoints: vi.fn(),
    onInsertVertex: vi.fn(),
    onRemoveVertex: vi.fn(),
    onPlaneCorners: vi.fn(),
    onReferencePoint: vi.fn(),
  }
}

function setup(overrides: Partial<Parameters<typeof PhotoCanvas>[0]> = {}) {
  const h = handlers()
  render(
    <PhotoCanvas
      imageUrl="http://files/working.jpg"
      imageWidth={1200}
      imageHeight={900}
      mode="regions"
      regions={[wall, rail]}
      planes={[plane]}
      hiddenLabels={new Set()}
      tool="select"
      drawLabel="wall"
      draft={[]}
      referenceStart={null}
      selectedRegionId={null}
      selectedPlaneId={null}
      {...h}
      {...overrides}
    />,
  )
  const stage = Konva.stages[Konva.stages.length - 1]
  return { h, stage }
}

const lines = (stage: Konva.Stage) => stage.find('Line')
const circles = (stage: Konva.Stage) => stage.find('Circle')

describe('PhotoCanvas (real canvas library)', () => {
  it('draws one shape per visible outline', () => {
    const { stage } = setup()
    expect(lines(stage)).toHaveLength(2)
    expect(circles(stage)).toHaveLength(0) // no handles until something is selected
  })

  it('hides the outlines of a hidden label', () => {
    const { stage } = setup({ hiddenLabels: new Set(['railing']) })
    expect(lines(stage)).toHaveLength(1)
  })

  it('shows a handle on every vertex and one in the middle of every side of the selected outline', () => {
    const { stage } = setup({ selectedRegionId: 'r1' })
    expect(circles(stage)).toHaveLength(4 + 4) // a closed square: 4 corners, 4 sides
    const { stage: line } = setup({ selectedRegionId: 'r2' })
    expect(circles(line)).toHaveLength(2 + 1) // an open line: 2 ends, 1 segment
  })

  it('selects an outline when it is clicked', () => {
    const { stage, h } = setup()
    lines(stage)[0].fire('click')
    expect(h.onSelectRegion).toHaveBeenCalledWith('r1')
  })

  it('reports a dragged vertex with its new position', () => {
    const { stage, h } = setup({ selectedRegionId: 'r1' })
    const vertex = circles(stage).find((c) => c.x() === 500 && c.y() === 100)!
    vertex.x(540)
    vertex.y(90)
    vertex.fire('dragend')
    const [id, points] = h.onRegionPoints.mock.calls[0] as [string, Point[]]
    expect(id).toBe('r1')
    expect(points[1]).toEqual([540, 90])
    expect(points[0]).toEqual([100, 100]) // the others stay
  })

  it('keeps a dragged vertex inside the photo', () => {
    const { stage, h } = setup({ selectedRegionId: 'r1' })
    const vertex = circles(stage).find((c) => c.x() === 500 && c.y() === 100)!
    vertex.x(5000)
    vertex.y(-40)
    vertex.fire('dragend')
    expect((h.onRegionPoints.mock.calls[0] as [string, Point[]])[1][1]).toEqual([1200, 0])
  })

  it('removes a vertex on double-click and inserts one from a middle handle', () => {
    const { stage, h } = setup({ selectedRegionId: 'r1' })
    const vertex = circles(stage).find((c) => c.x() === 100 && c.y() === 400)!
    vertex.fire('dblclick')
    expect(h.onRemoveVertex).toHaveBeenCalledWith('r1', 3)

    const middle = circles(stage).find((c) => c.x() === 300 && c.y() === 100)!
    middle.fire('click')
    expect(h.onInsertVertex).toHaveBeenCalledWith('r1', 1, [300, 100])
  })

  it('removes a vertex on a long press but not on a quick tap', () => {
    vi.useFakeTimers()
    try {
      const { stage, h } = setup({ selectedRegionId: 'r1' })
      const vertex = circles(stage).find((c) => c.x() === 100 && c.y() === 100)!
      vertex.fire('touchstart', { evt: {} })
      vi.advanceTimersByTime(300)
      vertex.fire('touchend', { evt: {} })
      vi.advanceTimersByTime(1000)
      expect(h.onRemoveVertex).not.toHaveBeenCalled()

      vertex.fire('touchstart', { evt: {} })
      vi.advanceTimersByTime(700)
      expect(h.onRemoveVertex).toHaveBeenCalledWith('r1', 0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('moves a whole selected shape and puts the shape back at the origin', () => {
    const { stage, h } = setup({ selectedRegionId: 'r1' })
    const shape = lines(stage)[0]
    shape.x(20)
    shape.y(-10)
    shape.fire('dragend')
    const [, points] = h.onRegionPoints.mock.calls[0] as [string, Point[]]
    expect(points[0]).toEqual([120, 90])
    expect(shape.x()).toBe(0)
  })

  it('does not let outlines be picked while measuring walls', () => {
    const { stage } = setup({ mode: 'measure', selectedPlaneId: 'p1' })
    expect(lines(stage).filter((l) => l.isListening())).toHaveLength(1) // only the wall quad
  })

  it('shows four corner handles on the selected wall and reports a dragged corner', () => {
    const { stage, h } = setup({ mode: 'measure', selectedPlaneId: 'p1' })
    const corners = circles(stage).filter((c) => c.draggable())
    expect(corners).toHaveLength(4)
    const topRight = corners.find((c) => c.x() === 500 && c.y() === 100)!
    topRight.x(520)
    topRight.y(110)
    topRight.fire('dragend')
    const [id, next] = h.onPlaneCorners.mock.calls[0] as [string, Point[]]
    expect(id).toBe('p1')
    expect(next).toEqual([[100, 100], [520, 110], [500, 400], [100, 400]])
  })

  it('shows the lengths the user marked on the wall', () => {
    const { stage } = setup({ mode: 'measure', selectedPlaneId: 'p1' })
    const orange = lines(stage).filter((l) => l.getAttr('stroke') === '#f59e0b')
    expect(orange).toHaveLength(1)
  })

  it('finishes an outline only on a double-click at the last point, not on quick clicks elsewhere', () => {
    const { stage, h } = setup({ tool: 'draw', draft: [[100, 100], [300, 100], [300, 250]] })
    const at = (x: number, y: number) => {
      const p = stage.getAbsoluteTransform().copy().point({ x, y })
      stage.setPointersPositions({ clientX: p.x, clientY: p.y } as unknown as MouseEvent)
    }
    at(700, 500) // two quick clicks somewhere else
    stage.fire('dblclick', { evt: {}, target: stage })
    expect(h.onDraftFinish).not.toHaveBeenCalled()

    at(300, 250) // a real double-click on the last point
    stage.fire('dblclick', { evt: {}, target: stage })
    expect(h.onDraftFinish).toHaveBeenCalledTimes(1)
  })

  it('shows the outline being drawn', () => {
    const { stage } = setup({ tool: 'draw', draft: [[10, 10], [200, 10], [200, 100]] })
    expect(lines(stage)).toHaveLength(3)
    expect(circles(stage)).toHaveLength(3)
  })
})
