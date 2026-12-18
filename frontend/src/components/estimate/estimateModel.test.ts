import { describe, expect, it } from 'vitest'

import type { CostLine } from '../../api/estimates'
import { assumptionViews } from './assumptions'
import {
  categoryColour,
  cheapestIndex,
  costCategoryName,
  costPerArea,
  finishedAreaM2,
  groupByCategory,
} from './estimateModel'

const line = (over: Partial<CostLine> = {}): CostLine => ({
  kind: 'material',
  category: 'paint',
  description: 'Exterior emulsion',
  buy: null,
  qty: 9,
  unit: 'L',
  amount_minor: 100000,
  low_minor: 90000,
  high_minor: 110000,
  formula: 'x',
  rate_source: 'catalogue',
  rates_updated_at: null,
  is_sample: false,
  ...over,
})

describe('estimate model', () => {
  it('names the kinds of cost, including the two that are not materials', () => {
    expect(costCategoryName('paint')).toBe('Paint')
    expect(costCategoryName('stone_cladding')).toBe('Stone cladding')
    expect(costCategoryName('preparation')).toBe('Preparation')
    expect(costCategoryName('scaffolding')).toBe('Scaffolding')
    expect(costCategoryName('accessory')).toBe('Helper materials')
    expect(costCategoryName('wall_art')).toBe('Wall art') // never a raw code
  })

  it('groups lines by category, the biggest first, with each share of the whole', () => {
    const groups = groupByCategory([
      line({ kind: 'labour', amount_minor: 300000 }),
      line({ category: 'preparation', kind: 'preparation', description: 'Wash', amount_minor: 100000 }),
      line({ amount_minor: 100000 }),
    ])
    expect(groups.map((g) => g.category)).toEqual(['paint', 'preparation'])
    expect(groups[0].amount).toBe(400000)
    expect(groups[0].share).toBeCloseTo(80)
    expect(groups[1].share).toBeCloseTo(20)
    // materials come before labour inside a group
    expect(groups[0].lines.map((l) => l.kind)).toEqual(['material', 'labour'])
  })

  it('gives every category its own solid colour, the same each time', () => {
    const colours = ['paint', 'texture', 'stone_cladding', 'tiles', 'panels', 'glass_railing', 'metal_railing', 'preparation', 'scaffolding', 'accessory'].map(
      (c) => categoryColour(c),
    )
    expect(new Set(colours).size).toBe(colours.length)
    colours.forEach((c) => expect(c).toMatch(/^#[0-9A-F]{6}$/i))
    expect(categoryColour('paint')).toBe(categoryColour('paint', ['paint', 'tiles']))
  })

  it('gives a category nobody planned for a spare colour instead of failing', () => {
    const a = categoryColour('glitter', ['paint', 'glitter', 'sparkle'])
    const b = categoryColour('sparkle', ['paint', 'glitter', 'sparkle'])
    expect(a).toMatch(/^#/)
    expect(a).not.toBe(b)
  })

  it('adds up the area the work covers from the labour lines per square metre only', () => {
    expect(
      finishedAreaM2([
        line({ kind: 'labour', unit: 'm²', qty: 40 }),
        line({ kind: 'labour', unit: 'm²', qty: 5.5 }),
        line({ kind: 'labour', unit: 'm', qty: 12 }), // a railing, per running metre
        line({ kind: 'material', unit: 'L', qty: 9 }),
        line({ kind: 'preparation', unit: 'm²', qty: 40 }),
      ]),
    ).toBeCloseTo(45.5)
    expect(finishedAreaM2([])).toBe(0)
  })

  it('works out the cost per square foot and per square metre', () => {
    const per = costPerArea(1_000_000, 100)
    expect(per?.m2).toBe(10000)
    expect(per?.sqft).toBeCloseTo(10000 / 10.7639, 3)
    expect(per?.areaSqft).toBeCloseTo(1076.39, 2)
    expect(costPerArea(1_000_000, 0)).toBeNull()
  })

  it('finds the one cheapest design, and none when it is a tie or there is only one', () => {
    expect(cheapestIndex([300, 100, 200])).toBe(1)
    expect(cheapestIndex([100, 100, 200])).toBeNull()
    expect(cheapestIndex([100])).toBeNull()
    expect(cheapestIndex([])).toBeNull()
  })
})

describe('assumptions', () => {
  it('puts anything that could make the figure wrong first, in amber, and says where to fix it', () => {
    const views = assumptionViews([
      { code: 'SIDE_EXCLUDED', side: 'rear' },
      { code: 'SAMPLE_RATES' },
      { code: 'NO_SCAFFOLDING' },
      { code: 'CHECK_MEASUREMENTS' },
    ])
    expect(views.map((v) => v.tone)).toEqual(['warn', 'warn', 'info', 'info'])
    expect(views[0].text).toMatch(/sample values, not real prices/)
    expect(views[0].fix).toEqual({ label: 'Change the rates', rates: true })
    expect(views[1].fix).toMatchObject({ step: 'measure' })
    expect(views[2].text).toBe('The back of the house is left out.')
    expect(views[2].fix).toBeUndefined()
  })

  it('never shows a raw code for an assumption it has no words for', () => {
    expect(assumptionViews([{ code: 'SOMETHING_NEW' }])[0].text).toBe('Another assumption applies to this estimate.')
  })

  it('names the material and what was changed when a rate is far from the catalogue', () => {
    const [view] = assumptionViews([{ code: 'RATE_FAR_FROM_CATALOGUE', material: 'Paint', what: 'price' }])
    expect(view.text).toBe('The price rate you entered for Paint is far from the catalogue figure. Check it.')
  })
})
