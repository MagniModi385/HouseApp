import { describe, expect, it } from 'vitest'

import type { DesignWarning, MaterialGuidance } from '../api/guidance'
import {
  CLIMATES,
  climateOption,
  countWarnings,
  oneLineReason,
  sortBySeverity,
  summaryText,
  verdictLabel,
  verdictTone,
  withoutRepeats,
} from './guidance'

const guidance = (over: Partial<MaterialGuidance> = {}): MaterialGuidance => ({
  material_id: 'm1',
  slug: 'paint',
  name: 'Paint',
  category: 'paint',
  score: 70,
  verdict: 'good',
  verdict_label: 'Good choice',
  pros: ['Easy to repaint.'],
  cons: ['Fades in strong sun.'],
  warnings: [],
  ...over,
})

const warning = (over: Partial<DesignWarning> = {}): DesignWarning => ({
  code: 'HEAVY_MATERIAL_CHECK_STRUCTURE',
  message: 'Heavy.',
  severity: 'caution',
  part: 'Front: Balcony 1',
  region_id: 'r1',
  side_id: null,
  material: 'Natural slate',
  slug: 'stone-slate-natural',
  ...over,
})

describe('climate', () => {
  it('has the five climates in plain words and falls back to not chosen', () => {
    expect(CLIMATES.map((c) => c.name)).toEqual(['Not chosen', 'Near the sea', 'Heavy rain', 'Hot and dry', 'Cold'])
    expect(climateOption('coastal').name).toBe('Near the sea')
    expect(climateOption(undefined).value).toBe('none')
  })
})

describe('verdicts', () => {
  it('is green, amber and red, with the server wording when it has some', () => {
    expect(verdictTone('good')).toBe('ok')
    expect(verdictTone('ok')).toBe('warn')
    expect(verdictTone('caution')).toBe('bad')
    expect(verdictLabel('caution')).toBe('Think twice')
    expect(verdictLabel('good', 'Great pick')).toBe('Great pick')
  })

  it('gives one reason: the warning for a caution, the first pro otherwise', () => {
    expect(oneLineReason(guidance())).toBe('Easy to repaint.')
    expect(
      oneLineReason(guidance({ verdict: 'caution', warnings: [{ code: 'X', message: 'Rusts.', severity: 'caution' }] })),
    ).toBe('Rusts.')
    expect(oneLineReason(guidance({ pros: [], cons: ['Only a con.'] }))).toBe('Only a con.')
    expect(oneLineReason(guidance({ pros: [], cons: [] }))).toBeNull()
  })
})

describe('warnings', () => {
  it('counts them, worst first, and says so in words', () => {
    const list = [warning({ severity: 'note' }), warning({ severity: 'caution', part: 'B' }), warning({ severity: 'note', part: 'C' })]
    const counts = countWarnings(list)
    expect(counts).toEqual({ caution: 1, note: 2, total: 3 })
    expect(sortBySeverity(list).map((w) => w.part)).toEqual(['B', 'Front: Balcony 1', 'C'])
    expect(summaryText(counts)).toBe('1 to think twice about, 2 to look after')
    expect(summaryText({ caution: 0, note: 1, total: 1 })).toBe('1 to look after')
  })

  it('drops a guidance warning the shopping list already shows (same code and material), and no other', () => {
    const list = [
      warning(),
      warning({ part: 'Front: Parapet 1' }),
      warning({ code: 'TILES_ON_PARAPET_WATERPROOFING', material: 'Brick-look clay tile', severity: 'note' }),
      warning({ code: 'MILD_STEEL_RUSTS_NEAR_SEA', material: 'Mild steel railing' }),
    ]
    const kept = withoutRepeats(list, [
      { code: 'HEAVY_MATERIAL_CHECK_STRUCTURE', material: 'natural slate' },
      { code: 'TILES_ON_PARAPET_WATERPROOFING', material: 'Some other tile' },
      { code: 'BARE_BRICK_NEEDS_PLASTER' },
    ])
    expect(kept.map((w) => w.code)).toEqual(['TILES_ON_PARAPET_WATERPROOFING', 'MILD_STEEL_RUSTS_NEAR_SEA'])
  })
})
