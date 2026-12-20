export type Point = [number, number]
export type DisplayUnits = 'imperial' | 'metric'

export const M_TO_FT = 3.28084
export const M2_TO_SQFT = 10.7639

export type LabelKind = 'polygon' | 'polyline'

export interface LabelInfo {
  id: string
  name: string
  kind: LabelKind
  color: string
  help: string
}

// One solid colour per label (no gradients). Plan section 5.3.
export const LABELS: LabelInfo[] = [
  { id: 'wall', name: 'Wall', kind: 'polygon', color: '#0f766e', help: 'A flat stretch of wall' },
  { id: 'custom_zone', name: 'Part of a wall', kind: 'polygon', color: '#7c3aed', help: 'For example stone on the lower half' },
  { id: 'window', name: 'Window', kind: 'polygon', color: '#1d4ed8', help: 'Cut out of the wall' },
  { id: 'door', name: 'Door', kind: 'polygon', color: '#c2410c', help: 'Cut out of the wall' },
  { id: 'gate', name: 'Gate', kind: 'polygon', color: '#a16207', help: 'Cut out of the wall' },
  { id: 'balcony', name: 'Balcony', kind: 'polygon', color: '#be185d', help: 'The front face of the balcony' },
  { id: 'parapet', name: 'Parapet', kind: 'polygon', color: '#4d7c0f', help: 'The low wall around a roof or balcony' },
  { id: 'compound_wall', name: 'Compound wall', kind: 'polygon', color: '#475569', help: 'The boundary wall' },
  { id: 'pillar', name: 'Pillar', kind: 'polygon', color: '#9f1239', help: 'A column' },
  { id: 'railing', name: 'Railing', kind: 'polyline', color: '#0e7490', help: 'Click along the railing' },
  { id: 'roof', name: 'Roof', kind: 'polygon', color: '#b45309', help: 'The roof, outlined like a wall' },
  // Older projects only: roof edges are no longer drawn, a roof is outlined instead.
  { id: 'roof_edge', name: 'Roof edge', kind: 'polyline', color: '#92400e', help: 'Click along the edge' },
  { id: 'occluder', name: 'Tree, car or pole in front', kind: 'polygon', color: '#dc2626', help: 'Hides the wall; kept in front of the new colours' },
]

/** The plural name of each part the app counts in a list ("Balconies"). */
export const PLURAL_NAMES: Record<string, string> = {
  wall: 'Walls',
  window: 'Windows',
  door: 'Doors',
  gate: 'Gates',
  balcony: 'Balconies',
  pillar: 'Pillars',
  railing: 'Railings',
  roof: 'Roofs',
  roof_edge: 'Roof edges',
  parapet: 'Parapets',
}

export const labelInfo = (id: string): LabelInfo =>
  LABELS.find((l) => l.id === id) ?? LABELS[0]

export const minPoints = (kind: LabelKind) => (kind === 'polygon' ? 3 : 2)

/** The attributes a new outline starts with (the server fills the same defaults). */
export function defaultAttributes(label: string): Record<string, unknown> {
  switch (label) {
    case 'window':
    case 'door':
    case 'gate':
      return { treat_as_opening: true }
    case 'balcony':
      return { soffit_depth_m: 0 }
    case 'parapet':
      return { both_sides: false }
    case 'compound_wall':
      return { both_sides: true }
    case 'pillar':
      return { shape: 'square', exposed_faces: 4 }
    case 'railing':
      return { height_m: 1.0 }
    case 'roof_edge':
      return { fascia_height_m: 0.3 }
    case 'occluder':
      return { kind: 'tree' }
    default:
      return {}
  }
}

// ---------------------------------------------------------------- units (D1: feet first)
export const toDisplayLength = (metres: number, units: DisplayUnits) =>
  units === 'imperial' ? metres * M_TO_FT : metres

export const fromDisplayLength = (value: number, units: DisplayUnits) =>
  units === 'imperial' ? value / M_TO_FT : value

export const lengthUnit = (units: DisplayUnits) => (units === 'imperial' ? 'ft' : 'm')

const trim = (n: number, digits: number) =>
  n.toLocaleString('en-IN', { maximumFractionDigits: digits, minimumFractionDigits: 0 })

/** "1,076 sq ft (100 m²)" with the project's preferred unit first. */
export function formatArea(m2: number, units: DisplayUnits): string {
  const sqft = `${trim(m2 * M2_TO_SQFT, 0)} sq ft`
  const sqm = `${trim(m2, 1)} m²`
  return units === 'imperial' ? `${sqft} (${sqm})` : `${sqm} (${sqft})`
}

/** The two halves of `formatArea`, for a layout that shows them apart: ["1,076 sq ft", "100 m²"]. */
export function areaParts(m2: number, units: DisplayUnits): [string, string] {
  const sqft = `${trim(m2 * M2_TO_SQFT, 0)} sq ft`
  const sqm = `${trim(m2, 1)} m²`
  return units === 'imperial' ? [sqft, sqm] : [sqm, sqft]
}

/** The two halves of `formatLength`, for a layout that shows them apart: ["32.8 ft", "10 m"]. */
export function lengthParts(metres: number, units: DisplayUnits): [string, string] {
  const ft = `${trim(metres * M_TO_FT, 1)} ft`
  const m = `${trim(metres, 2)} m`
  return units === 'imperial' ? [ft, m] : [m, ft]
}

/** "32.8 ft (10 m)" with the project's preferred unit first. */
export function formatLength(metres: number, units: DisplayUnits): string {
  const ft = `${trim(metres * M_TO_FT, 1)} ft`
  const m = `${trim(metres, 2)} m`
  return units === 'imperial' ? `${ft} (${m})` : `${m} (${ft})`
}

export const formatBand = (low: number, high: number, m2: number) =>
  m2 > 0 ? `±${Math.round(((high - low) / 2 / m2) * 100)}%` : ''

/** The same band in plain words: "about 6% either way". */
export const formatBandPlain = (low: number, high: number, m2: number) =>
  m2 > 0 ? `about ${Math.round(((high - low) / 2 / m2) * 100)}% either way` : ''

export const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])

export const midpoint = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]

export const flatten = (points: Point[]): number[] => points.flat()
