import { describe, expect, it } from 'vitest'

import {
  canRedo,
  canUndo,
  defaultCorners,
  editorReducer,
  initialState,
  isDirty,
  midpoints,
  newPlane,
  newRegion,
  type EditorAction,
  type EditorState,
} from './editorState'
import type { Point } from './geometry'

const square: Point[] = [
  [0, 0],
  [100, 0],
  [100, 100],
  [0, 100],
]

function run(state: EditorState, ...actions: EditorAction[]) {
  return actions.reduce(editorReducer, state)
}

const loaded = () => run(initialState(), { type: 'load', regions: [], planes: [], version: 4 })

describe('editor state', () => {
  it('starts clean at the version it was loaded with', () => {
    const state = loaded()
    expect(state.version).toBe(4)
    expect(isDirty(state)).toBe(false)
    expect(canUndo(state)).toBe(false)
  })

  it('adds an outline, selects it and marks the work as unsaved', () => {
    const region = newRegion('window', square, 0)
    const state = run(loaded(), { type: 'addRegion', region })
    expect(state.present.regions).toHaveLength(1)
    expect(state.selectedRegionId).toBe(region.id)
    expect(state.present.regions[0].geometry_type).toBe('polygon')
    expect(state.present.regions[0].attributes).toEqual({ treat_as_opening: true })
    expect(isDirty(state)).toBe(true)
  })

  it('adds several outlines in one undo step and selects none', () => {
    const wall = newRegion('wall', square, 0, 'ai')
    const door = newRegion('door', square, 1, 'ai')
    let state = run(loaded(), { type: 'addRegions', regions: [wall, door] })
    expect(state.present.regions.map((r) => r.id)).toEqual([wall.id, door.id])
    expect(state.present.regions.every((r) => r.source === 'ai')).toBe(true)
    expect(state.selectedRegionId).toBeNull()
    expect(state.past).toHaveLength(1)
    expect(isDirty(state)).toBe(true)

    state = run(state, { type: 'undo' })
    expect(state.present.regions).toHaveLength(0)
    expect(isDirty(state)).toBe(false)
    state = run(state, { type: 'redo' })
    expect(state.present.regions).toHaveLength(2)
  })

  it('adding no outlines changes nothing', () => {
    const before = loaded()
    expect(run(before, { type: 'addRegions', regions: [] })).toBe(before)
  })

  it('undoes and redoes every kind of change', () => {
    const region = newRegion('wall', square, 0)
    let state = run(loaded(), { type: 'addRegion', region })
    state = run(state, { type: 'setPoints', id: region.id, points: [[1, 1], [50, 1], [50, 50]] })
    state = run(state, { type: 'patchRegion', id: region.id, patch: { label: 'door' } })
    expect(state.present.regions[0].label).toBe('door')

    state = run(state, { type: 'undo' })
    expect(state.present.regions[0].label).toBe('wall')
    state = run(state, { type: 'undo' })
    expect(state.present.regions[0].points).toEqual(square)
    state = run(state, { type: 'redo' }, { type: 'redo' })
    expect(state.present.regions[0].label).toBe('door')
    expect(canRedo(state)).toBe(false)
  })

  it('a new change clears what could be redone', () => {
    const a = newRegion('wall', square, 0)
    let state = run(loaded(), { type: 'addRegion', region: a }, { type: 'undo' })
    expect(canRedo(state)).toBe(true)
    state = run(state, { type: 'addRegion', region: newRegion('door', square, 0) })
    expect(canRedo(state)).toBe(false)
  })

  it('is clean again after undoing everything or after a save', () => {
    const region = newRegion('wall', square, 0)
    let state = run(loaded(), { type: 'addRegion', region })
    expect(isDirty(run(state, { type: 'undo' }))).toBe(false)

    state = run(state, { type: 'saved', regions: state.present.regions, planes: [], version: 5 })
    expect(isDirty(state)).toBe(false)
    expect(state.version).toBe(5)
    expect(canUndo(state)).toBe(true) // saving keeps the history
  })

  it('removes a vertex but never leaves fewer than a shape needs', () => {
    const wall = newRegion('wall', square, 0)
    const rail = newRegion('railing', [[0, 0], [50, 0], [100, 0]], 1)
    let state = run(loaded(), { type: 'addRegion', region: wall }, { type: 'addRegion', region: rail })
    state = run(state, { type: 'removeVertex', id: wall.id, index: 0 })
    expect(state.present.regions[0].points).toHaveLength(3)
    const tooFew = run(state, { type: 'removeVertex', id: wall.id, index: 0 })
    expect(tooFew.present.regions[0].points).toHaveLength(3)

    state = run(state, { type: 'removeVertex', id: rail.id, index: 1 })
    expect(state.present.regions[1].points).toHaveLength(2)
    expect(run(state, { type: 'removeVertex', id: rail.id, index: 0 }).present.regions[1].points).toHaveLength(2)
  })

  it('inserts a vertex in the middle of a side', () => {
    const wall = newRegion('wall', square, 0)
    const state = run(loaded(), { type: 'addRegion', region: wall }, {
      type: 'insertVertex',
      id: wall.id,
      index: 1,
      point: [50, 0],
    })
    expect(state.present.regions[0].points[1]).toEqual([50, 0])
    expect(state.present.regions[0].points).toHaveLength(5)
  })

  it('finds where the new vertex handles go', () => {
    const spots = midpoints(square, true)
    expect(spots).toHaveLength(4)
    expect(spots[0]).toEqual({ index: 1, at: [50, 0] })
    expect(spots[3]).toEqual({ index: 4, at: [0, 50] })
    expect(midpoints([[0, 0], [10, 0], [10, 10]], false)).toHaveLength(2)
  })

  it('deletes an outline and clears the selection', () => {
    const region = newRegion('wall', square, 0)
    const state = run(loaded(), { type: 'addRegion', region }, { type: 'deleteRegion', id: region.id })
    expect(state.present.regions).toEqual([])
    expect(state.selectedRegionId).toBeNull()
  })

  it('moves an outline up or down and keeps the order whole numbers', () => {
    const a = newRegion('wall', square, 0)
    const b = newRegion('custom_zone', square, 1)
    const c = newRegion('window', square, 2)
    let state = run(
      loaded(),
      { type: 'addRegion', region: a },
      { type: 'addRegion', region: b },
      { type: 'addRegion', region: c },
    )
    state = run(state, { type: 'moveZ', id: a.id, delta: 2 })
    const order = Object.fromEntries(state.present.regions.map((r) => [r.label, r.z_order]))
    expect(order).toEqual({ custom_zone: 0, window: 1, wall: 2 })
    expect(run(state, { type: 'moveZ', id: a.id, delta: 1 })).toBe(state) // already on top
  })

  it('adds, moves and deletes walls', () => {
    const plane = newPlane(defaultCorners(1200, 900), 'front', 1)
    let state = run(loaded(), { type: 'addPlane', plane })
    expect(state.selectedPlaneId).toBe(plane.id)
    expect(plane.corners).toHaveLength(4)
    expect(plane.name).toBe('Wall 1')

    const moved: Point[] = [[10, 10], [900, 10], [900, 700], [10, 700]]
    state = run(state, { type: 'setCorners', id: plane.id, corners: moved })
    expect(state.present.planes[0].corners).toEqual(moved)
    state = run(state, { type: 'deletePlane', id: plane.id })
    expect(state.present.planes).toEqual([])
    expect(state.selectedPlaneId).toBeNull()
  })

  it('loading a new photo forgets the old history and selection', () => {
    const region = newRegion('wall', square, 0)
    let state = run(loaded(), { type: 'addRegion', region })
    state = run(state, { type: 'load', regions: [], planes: [], version: 9 })
    expect(canUndo(state)).toBe(false)
    expect(state.selectedRegionId).toBeNull()
    expect(state.version).toBe(9)
  })

  it('adopts frames made for the user without leaving unsaved changes, and saves them with the next edit', () => {
    const made = newPlane(square, 'front', 1)
    let state = run(loaded(), { type: 'adoptFrames', planes: [made] })
    expect(state.present.planes).toEqual([made])
    expect(state.saved.planes).toEqual([made])
    expect(isDirty(state)).toBe(false)
    expect(canUndo(state)).toBe(false)
    expect(state.selectedPlaneId).toBe(made.id)

    state = run(state, { type: 'patchPlane', id: made.id, patch: { calibration: { method: 'A', width_m: 8, height_m: 6, references: [] } } })
    expect(isDirty(state)).toBe(true)
    state = run(state, { type: 'undo' })
    expect(state.present.planes).toEqual([made]) // undo goes back to the frame, not to no frame
    expect(isDirty(state)).toBe(false)
  })

  it('adopting no frames changes nothing', () => {
    const state = loaded()
    expect(run(state, { type: 'adoptFrames', planes: [] })).toBe(state)
  })

  it('keeps only the last hundred steps', () => {
    let state = loaded()
    for (let i = 0; i < 130; i++) {
      state = run(state, { type: 'addRegion', region: newRegion('wall', square, i) })
    }
    expect(state.past).toHaveLength(100)
  })
})
