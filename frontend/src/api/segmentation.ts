import { apiFetch, jsonBody } from './client'
import type { Point } from '../lib/geometry'

export interface SegmentationStatus {
  configured: boolean
  available: boolean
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
