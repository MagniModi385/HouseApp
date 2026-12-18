import { describe, expect, it } from 'vitest'

import type { Assignment, Material } from '../api/materials'
import { applyMaterial, countPacks, formatQty, partKey, shownColour, totalPacks, warningText, withoutPart, type Part } from './materials'

const material = (over: Partial<Material> = {}): Material => ({
  id: 'm1',
  slug: 'paint',
  name: 'Paint',
  category: 'paint',
  applicable_labels: ['wall', 'pillar'],
  calc_method: 'coverage',
  unit: 'L',
  default_coats: 2,
  tile_sizes: [],
  durability_years: 8,
  maintenance: null,
  suitability: null,
  weight_kg_m2: null,
  swatch_hex: '#ffffff',
  colours: [],
  is_sample: true,
  ...over,
})

const part = (key: string, label: string, side = false): Part => ({
  key,
  regionId: side ? null : key,
  sideId: side ? key : null,
  label,
  name: key,
  side: 'Front',
  areaM2: 10,
  lengthM: null,
})

describe('applyMaterial', () => {
  const existing: Assignment[] = [
    { region_id: 'a', side_id: null, material_id: 'old', options: {} },
    { region_id: 'z', side_id: null, material_id: 'keep', options: {} },
  ]

  it('replaces the chosen part and keeps the others', () => {
    const next = applyMaterial(existing, [part('a', 'wall')], material(), { coats: 3 })
    expect(next).toEqual([
      { region_id: 'z', side_id: null, material_id: 'keep', options: {} },
      { region_id: 'a', side_id: null, material_id: 'm1', options: { coats: 3 } },
    ])
  })

  it('gives every target the same material and skips parts it does not suit', () => {
    const next = applyMaterial([], [part('a', 'wall'), part('b', 'wall'), part('c', 'window')], material(), {})
    expect(next.map((a) => a.region_id)).toEqual(['a', 'b'])
  })

  it('works for a whole typed-in side', () => {
    const next = applyMaterial([], [part('s1', 'wall', true)], material(), {})
    expect(next).toEqual([{ region_id: null, side_id: 's1', material_id: 'm1', options: {} }])
    expect(partKey(next[0])).toBe('s1')
  })
})

describe('helpers', () => {
  it('takes a part off', () => {
    const list: Assignment[] = [{ region_id: 'a', side_id: null, material_id: 'm', options: {} }]
    expect(withoutPart(list, part('a', 'wall'))).toEqual([])
  })

  it('formats quantities for people', () => {
    expect(formatQty(8.2971, 'L')).toBe('8.3 L')
    expect(formatQty(1234.4, 'm²')).toBe('1,234 m²')
  })

  it('names the warning and the material it is about', () => {
    expect(warningText({ code: 'HEAVY_MATERIAL_CHECK_STRUCTURE', material: 'Slate' })).toMatch(/^Slate is heavy/)
    expect(warningText({ code: 'SOMETHING_NEW' })).toBe('SOMETHING_NEW')
  })
})

describe('packs and colours', () => {
  it('counts the packs, boxes and sheets in a purchase line', () => {
    expect(countPacks('1 × 10 L + 1 × 4 L + 1 × 1 L = 15 L')).toBe(3)
    expect(countPacks('2 × 40 kg + 1 × 20 kg = 100 kg')).toBe(3)
    expect(countPacks('17 boxes')).toBe(17)
    expect(countPacks('1 box')).toBe(1)
    expect(countPacks('18 sheets')).toBe(18)
    expect(countPacks('7.6 m')).toBeNull()
  })

  it('adds up the lines that are counted in packs', () => {
    expect(totalPacks([{ purchase_text: '2 × 4 L = 8 L' }, { purchase_text: '3 boxes' }, { purchase_text: '7.6 m' }])).toEqual({
      packs: 5,
      counted: 2,
    })
    expect(totalPacks([{ purchase_text: '7.6 m' }])).toEqual({ packs: 0, counted: 0 })
  })

  it('shows the colour picked, otherwise the material swatch', () => {
    const m = material({ swatch_hex: '#111111' })
    expect(shownColour({ options: { colour_hex: '#222222' } }, m)).toBe('#222222')
    expect(shownColour({ options: {} }, m)).toBe('#111111')
    expect(shownColour(undefined, undefined)).toBeNull()
  })
})
