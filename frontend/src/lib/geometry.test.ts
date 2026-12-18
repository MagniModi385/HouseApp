import { describe, expect, it } from 'vitest'

import {
  LABELS,
  defaultAttributes,
  formatArea,
  formatBand,
  formatLength,
  fromDisplayLength,
  labelInfo,
  midpoint,
  minPoints,
  toDisplayLength,
} from './geometry'

describe('units', () => {
  it('shows square feet first for an imperial project and square metres first for a metric one', () => {
    expect(formatArea(100, 'imperial')).toBe('1,076 sq ft (100 m²)')
    expect(formatArea(100, 'metric')).toBe('100 m² (1,076 sq ft)')
  })

  it('shows lengths in feet or metres first', () => {
    expect(formatLength(10, 'imperial')).toBe('32.8 ft (10 m)')
    expect(formatLength(10, 'metric')).toBe('10 m (32.8 ft)')
  })

  it('converts typed lengths back to metres', () => {
    expect(fromDisplayLength(toDisplayLength(2.1, 'imperial'), 'imperial')).toBeCloseTo(2.1)
    expect(fromDisplayLength(7, 'imperial')).toBeCloseTo(2.1336, 3)
    expect(fromDisplayLength(2.1, 'metric')).toBe(2.1)
  })

  it('writes the uncertainty band as a percentage', () => {
    expect(formatBand(94, 106, 100)).toBe('±6%')
    expect(formatBand(0, 0, 0)).toBe('')
  })
})

describe('labels', () => {
  it('has a distinct solid colour for every label', () => {
    const colours = LABELS.map((l) => l.color)
    expect(new Set(colours).size).toBe(colours.length)
    expect(colours.every((c) => /^#[0-9a-f]{6}$/.test(c))).toBe(true)
  })

  it('draws railings and roof edges as lines and the rest as shapes', () => {
    expect(labelInfo('railing').kind).toBe('polyline')
    expect(labelInfo('roof_edge').kind).toBe('polyline')
    expect(labelInfo('window').kind).toBe('polygon')
    expect(minPoints('polygon')).toBe(3)
    expect(minPoints('polyline')).toBe(2)
  })

  it('starts each label with the attributes the server expects', () => {
    expect(defaultAttributes('window')).toEqual({ treat_as_opening: true })
    expect(defaultAttributes('compound_wall')).toEqual({ both_sides: true })
    expect(defaultAttributes('parapet')).toEqual({ both_sides: false })
    expect(defaultAttributes('pillar')).toEqual({ shape: 'square', exposed_faces: 4 })
    expect(defaultAttributes('railing')).toEqual({ height_m: 1.0 })
    expect(defaultAttributes('wall')).toEqual({})
  })

  it('finds the middle of a segment', () => {
    expect(midpoint([0, 0], [10, 20])).toEqual([5, 10])
  })
})
