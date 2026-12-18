import { describe, expect, it } from 'vitest'

import type { Project } from '../api/projects'
import { project } from '../test/mockApi'
import { changeUnits, sameForm, toChanges, toForm, validate } from './detailsForm'

const p = (over: Record<string, unknown> = {}) => project(over) as unknown as Project

describe('details form', () => {
  it('starts from the project, with costs as plain numbers and rupees', () => {
    const form = toForm(p({ contingency_pct: 7.5, scaffolding_mode: 'lump_sum', scaffolding_rate_minor: 1250000 }))
    expect(form.contingency).toBe('7.5')
    expect(form.taxMaterial).toBe('18')
    expect(form.scaffoldingRate).toBe('12500')
  })

  it('shows a rate per square foot first (a rate per m2 is kept per m2)', () => {
    const form = toForm(p({ scaffolding_mode: 'per_m2', scaffolding_rate_minor: 10764 }))
    expect(form.scaffoldingRate).toBe('10')
    expect(toForm(p({ scaffolding_mode: 'per_m2', scaffolding_rate_minor: 10764, display_units: 'metric' })).scaffoldingRate).toBe('107.64')
  })

  it('sends only the basics when the costs did not change', () => {
    const project = p()
    expect(toChanges(toForm(project), project)).toEqual({
      name: 'Our house',
      storeys: 1,
      surface_condition: 'painted_good',
      display_units: 'imperial',
    })
  })

  it('sends a cost that changed, with the rate as paise per m2', () => {
    const project = p()
    const form = { ...toForm(project), contingency: '10', scaffoldingMode: 'per_m2' as const, scaffoldingRate: '10' }
    expect(toChanges(form, project)).toMatchObject({
      contingency_pct: 10,
      scaffolding_mode: 'per_m2',
      scaffolding_rate_minor: 10764,
    })
  })

  it('does not send a rate when scaffolding is switched off', () => {
    const project = p({ scaffolding_mode: 'lump_sum', scaffolding_rate_minor: 500000 })
    const form = { ...toForm(project), scaffoldingMode: 'none' as const }
    const changes = toChanges(form, project)
    expect(changes.scaffolding_mode).toBe('none')
    expect(changes).not.toHaveProperty('scaffolding_rate_minor')
  })

  it('starts with the climate not chosen when the project has none', () => {
    expect(toForm(p()).climate).toBe('none')
    expect(toForm(p({ climate: 'coastal' })).climate).toBe('coastal')
  })

  it('sends the climate only when it changed', () => {
    const project = p({ climate: 'coastal' })
    expect(toChanges(toForm(project), project)).not.toHaveProperty('climate')
    expect(toChanges({ ...toForm(project), climate: 'cold' }, project)).toMatchObject({ climate: 'cold' })
    // choosing "not chosen" again is a change too
    expect(toChanges({ ...toForm(project), climate: 'none' }, project)).toMatchObject({ climate: 'none' })
  })

  it('keeps the money the same when the units are switched', () => {
    const form = toForm(p({ scaffolding_mode: 'per_m2', scaffolding_rate_minor: 10764 }))
    const metric = changeUnits(form, 'metric')
    expect(metric.scaffoldingRate).toBe('107.64')
    expect(changeUnits(metric, 'imperial').scaffoldingRate).toBe('10')
    expect(changeUnits(form, 'imperial')).toBe(form)
  })

  it('knows when two forms are the same', () => {
    const form = toForm(p())
    expect(sameForm(form, { ...form })).toBe(true)
    expect(sameForm(form, { ...form, name: 'Other' })).toBe(false)
  })

  it('checks the name and the percentages', () => {
    const form = toForm(p())
    expect(validate(form)).toEqual({})
    expect(validate({ ...form, name: '  ' }).name).toBeDefined()
    expect(validate({ ...form, contingency: '51' }).contingency).toBe('Enter a number from 0 to 50.')
    expect(validate({ ...form, taxMaterial: '' }).taxMaterial).toBeDefined()
    expect(validate({ ...form, taxLabour: '-1' }).taxLabour).toBeDefined()
    expect(validate({ ...form, scaffoldingMode: 'lump_sum', scaffoldingRate: 'lots' }).scaffoldingRate).toBeDefined()
    // a rate is not needed when scaffolding is off
    expect(validate({ ...form, scaffoldingRate: 'lots' })).toEqual({})
  })
})
