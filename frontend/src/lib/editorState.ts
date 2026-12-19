import {
  defaultAttributes,
  labelInfo,
  midpoint,
  minPoints,
  type Point,
} from './geometry'
import { uuid } from './uuid'

export interface EditorRegion {
  id: string
  label: string
  geometry_type: 'polygon' | 'polyline'
  points: Point[]
  z_order: number
  plane_id: string | null
  attributes: Record<string, unknown>
  source?: string
}

export interface Reference {
  p1: Point
  p2: Point
  axis: 'horizontal' | 'vertical'
  length_m: number
}

export interface CalibrationSpec {
  method: 'A' | 'B-measured' | 'B-default' | 'C'
  width_m?: number | null
  height_m?: number | null
  references: Reference[]
}

export interface EditorPlane {
  id: string
  name: string
  side: string | null
  corners: Point[]
  calibration: CalibrationSpec | null
  status?: string
  scale_x?: number | null
  scale_y?: number | null
  oblique?: boolean
}

export interface Snapshot {
  regions: EditorRegion[]
  planes: EditorPlane[]
}

export interface EditorState {
  present: Snapshot
  past: Snapshot[]
  future: Snapshot[]
  saved: Snapshot
  version: number
  selectedRegionId: string | null
  selectedPlaneId: string | null
}

export type EditorAction =
  | { type: 'load'; regions: EditorRegion[]; planes: EditorPlane[]; version: number }
  | { type: 'saved'; regions: EditorRegion[]; planes: EditorPlane[]; version: number }
  | { type: 'addRegion'; region: EditorRegion }
  | { type: 'addRegions'; regions: EditorRegion[] }
  | { type: 'patchRegion'; id: string; patch: Partial<EditorRegion> }
  | { type: 'setPoints'; id: string; points: Point[] }
  | { type: 'removeVertex'; id: string; index: number }
  | { type: 'insertVertex'; id: string; index: number; point: Point }
  | { type: 'deleteRegion'; id: string }
  | { type: 'moveZ'; id: string; delta: number }
  | { type: 'addPlane'; plane: EditorPlane }
  | { type: 'adoptFrames'; planes: EditorPlane[] }
  | { type: 'patchPlane'; id: string; patch: Partial<EditorPlane> }
  | { type: 'setCorners'; id: string; corners: Point[] }
  | { type: 'deletePlane'; id: string }
  | { type: 'selectRegion'; id: string | null }
  | { type: 'selectPlane'; id: string | null }
  | { type: 'setVersion'; version: number }
  | { type: 'undo' }
  | { type: 'redo' }

const HISTORY_LIMIT = 100

export function initialState(): EditorState {
  const empty: Snapshot = { regions: [], planes: [] }
  return {
    present: empty,
    past: [],
    future: [],
    saved: empty,
    version: 1,
    selectedRegionId: null,
    selectedPlaneId: null,
  }
}

export const newId = () => uuid()

export function newRegion(
  label: string,
  points: Point[],
  zOrder: number,
  source: 'user' | 'ai' = 'user',
): EditorRegion {
  const info = labelInfo(label)
  return {
    id: newId(),
    label,
    geometry_type: info.kind,
    points,
    z_order: zOrder,
    plane_id: null,
    attributes: defaultAttributes(label),
    source,
  }
}

export function newPlane(corners: Point[], side: string | null, n: number): EditorPlane {
  return { id: newId(), name: `Wall ${n}`, side, corners, calibration: null }
}

/** A new rectangle covering the middle of a photo, as a starting wall. */
export function defaultCorners(width: number, height: number): Point[] {
  const x0 = width * 0.15
  const x1 = width * 0.85
  const y0 = height * 0.2
  const y1 = height * 0.85
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ]
}

function commit(state: EditorState, next: Snapshot): EditorState {
  return {
    ...state,
    present: next,
    past: [...state.past, state.present].slice(-HISTORY_LIMIT),
    future: [],
  }
}

const mapRegion = (s: Snapshot, id: string, fn: (r: EditorRegion) => EditorRegion): Snapshot => ({
  ...s,
  regions: s.regions.map((r) => (r.id === id ? fn(r) : r)),
})

const mapPlane = (s: Snapshot, id: string, fn: (p: EditorPlane) => EditorPlane): Snapshot => ({
  ...s,
  planes: s.planes.map((p) => (p.id === id ? fn(p) : p)),
})

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  const s = state.present
  switch (action.type) {
    case 'load':
    case 'saved': {
      const snapshot = { regions: action.regions, planes: action.planes }
      const keep = action.type === 'saved'
      return {
        present: snapshot,
        past: keep ? state.past : [],
        future: keep ? state.future : [],
        saved: snapshot,
        version: action.version,
        selectedRegionId:
          keep && snapshot.regions.some((r) => r.id === state.selectedRegionId)
            ? state.selectedRegionId
            : null,
        selectedPlaneId:
          keep && snapshot.planes.some((p) => p.id === state.selectedPlaneId)
            ? state.selectedPlaneId
            : (snapshot.planes[0]?.id ?? null),
      }
    }
    case 'addRegion':
      return {
        ...commit(state, { ...s, regions: [...s.regions, action.region] }),
        selectedRegionId: action.region.id,
      }
    case 'addRegions':
      // several outlines in one undo step (the parts the app found); nothing is selected afterwards
      if (action.regions.length === 0) return state
      return {
        ...commit(state, { ...s, regions: [...s.regions, ...action.regions] }),
        selectedRegionId: null,
      }
    case 'patchRegion':
      return commit(state, mapRegion(s, action.id, (r) => ({ ...r, ...action.patch })))
    case 'setPoints':
      return commit(state, mapRegion(s, action.id, (r) => ({ ...r, points: action.points })))
    case 'removeVertex': {
      const region = s.regions.find((r) => r.id === action.id)
      if (!region || region.points.length <= minPoints(region.geometry_type)) return state
      return commit(
        state,
        mapRegion(s, action.id, (r) => ({
          ...r,
          points: r.points.filter((_, i) => i !== action.index),
        })),
      )
    }
    case 'insertVertex':
      return commit(
        state,
        mapRegion(s, action.id, (r) => ({
          ...r,
          points: [...r.points.slice(0, action.index), action.point, ...r.points.slice(action.index)],
        })),
      )
    case 'deleteRegion':
      return {
        ...commit(state, { ...s, regions: s.regions.filter((r) => r.id !== action.id) }),
        selectedRegionId: state.selectedRegionId === action.id ? null : state.selectedRegionId,
      }
    case 'moveZ': {
      const ordered = [...s.regions].sort((a, b) => a.z_order - b.z_order)
      const from = ordered.findIndex((r) => r.id === action.id)
      const to = from + action.delta
      if (from < 0 || to < 0 || to >= ordered.length) return state
      const [moved] = ordered.splice(from, 1)
      ordered.splice(to, 0, moved)
      const renumbered = new Map(ordered.map((r, i) => [r.id, i]))
      return commit(state, {
        ...s,
        regions: s.regions.map((r) => ({ ...r, z_order: renumbered.get(r.id) ?? r.z_order })),
      })
    }
    case 'addPlane':
      return {
        ...commit(state, { ...s, planes: [...s.planes, action.plane] }),
        selectedPlaneId: action.plane.id,
      }
    case 'adoptFrames': {
      // Frames made for the user, not by the user: they count as how the work started, so opening the
      // step does not leave "unsaved changes" behind. They are saved with the first real edit.
      if (action.planes.length === 0) return state
      const planes = [...s.planes, ...action.planes]
      const adopt = (snapshot: Snapshot): Snapshot => ({ ...snapshot, planes: [...snapshot.planes, ...action.planes] })
      return {
        ...state,
        present: { ...s, planes },
        saved: adopt(state.saved),
        past: state.past.map(adopt),
        future: state.future.map(adopt),
        selectedPlaneId: state.selectedPlaneId ?? action.planes[0].id,
      }
    }
    case 'patchPlane':
      return commit(state, mapPlane(s, action.id, (p) => ({ ...p, ...action.patch })))
    case 'setCorners':
      return commit(state, mapPlane(s, action.id, (p) => ({ ...p, corners: action.corners })))
    case 'deletePlane': {
      const planes = s.planes.filter((p) => p.id !== action.id)
      return {
        ...commit(state, { ...s, planes }),
        selectedPlaneId:
          state.selectedPlaneId === action.id ? (planes[0]?.id ?? null) : state.selectedPlaneId,
      }
    }
    case 'setVersion':
      return { ...state, version: action.version }
    case 'selectRegion':
      return { ...state, selectedRegionId: action.id }
    case 'selectPlane':
      return { ...state, selectedPlaneId: action.id }
    case 'undo': {
      const previous = state.past[state.past.length - 1]
      if (!previous) return state
      return {
        ...state,
        present: previous,
        past: state.past.slice(0, -1),
        future: [state.present, ...state.future],
      }
    }
    case 'redo': {
      const [next, ...rest] = state.future
      if (!next) return state
      return { ...state, present: next, past: [...state.past, state.present], future: rest }
    }
  }
}

export const canUndo = (state: EditorState) => state.past.length > 0
export const canRedo = (state: EditorState) => state.future.length > 0

export const isDirty = (state: EditorState) =>
  JSON.stringify(state.present) !== JSON.stringify(state.saved)

/** Index where a vertex inserted at the middle of segment i goes. */
export const midpoints = (points: Point[], closed: boolean): { index: number; at: Point }[] => {
  const count = closed ? points.length : points.length - 1
  return Array.from({ length: count }, (_, i) => ({
    index: i + 1,
    at: midpoint(points[i], points[(i + 1) % points.length]),
  }))
}
