import { apiFetch, jsonBody } from './client'
import type { Point } from '../lib/geometry'

export interface SegmentationStatus {
  configured: boolean
  available: boolean
  /** The service can also find the parts (walls, windows, doors) of a whole photo. */
  find_parts?: boolean
}

export interface Click {
  x: number
  y: number
  label: 0 | 1 // 1: this is the part; 0: leave this out
}

export interface Suggestion {
  polygon: Point[]
  extra_polygons: Point[][]
  score: number
  area_frac: number
}

export const getSegmentationStatus = () => apiFetch<SegmentationStatus>('/segmentation/status')

export const segmentPart = (imageId: string, points: Click[], box: [number, number, number, number] | null) =>
  apiFetch<Suggestion>(`/images/${imageId}/segment-point`, {
    method: 'POST',
    ...jsonBody({ points, box }),
  })

export type FoundLabel = 'wall' | 'window' | 'door' | 'balcony' | 'pillar' | 'railing'

export interface FoundPart {
  label: FoundLabel
  /** A polygon in the photo's working-copy pixels, like an outline. */
  points: Point[]
  score: number
  /** `check`: the app is less sure, so it is not ticked at first. */
  confidence: 'likely' | 'check'
  note: string | null
}

export interface FoundParts {
  parts: FoundPart[]
  seconds: number
  engine: string
}

/** "Find the parts for me": the service looks at the whole photo (10 to 30 seconds). Nothing is saved. */
export const findParts = (imageId: string) =>
  apiFetch<FoundParts>(`/images/${imageId}/find-parts`, { method: 'POST' })
