import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { Measurements, TotalsEntry } from '../../api/geometry'
import { resetAfterEachTest } from '../../test/hooks'
import { MeasureResult } from './MeasureResult'

resetAfterEachTest()

const entry = (count: number, area: number, band = 0.06, length = 0): TotalsEntry => ({
  count,
  area_m2: area,
  area_low_m2: area * (1 - band),
  area_high_m2: area * (1 + band),
  length_m: length,
})

const data = (totals: Record<string, TotalsEntry>): Measurements => ({
  project_version: 3,
  sides: [],
  totals,
  warnings: [],
})

/** A house with everything the brief names. */
const FULL = {
  wall: entry(2, 100),
  window: entry(4, 8, 0.1),
  door: entry(1, 4),
  gate: entry(1, 5.6, 0.1),
  balcony: entry(1, 7.2, 0.1),
  pillar: entry(2, 6, 0.1),
  railing: entry(1, 12, 0.1, 12),
  roof_edge: entry(2, 9, 0.1, 30),
  parapet: entry(1, 20, 0.1),
}

const panel = () => within(screen.getByRole('region', { name: 'Measurements' }))
const row = (name: string) => screen.getByText(name).closest('div') as HTMLElement

describe('What we measured', () => {
  it('keeps the walls, windows and doors rows as they were', () => {
    render(<MeasureResult data={data({ wall: entry(2, 100), window: entry(4, 8) })} units="imperial" />)
    expect(panel().getByText('Walls (2)')).toBeInTheDocument()
    expect(panel().getByText('1,076 sq ft')).toBeInTheDocument()
    expect(panel().getByText('Windows (4)')).toBeInTheDocument()
    expect(panel().getByText('Doors')).toBeInTheDocument()
    expect(panel().getByText('None outlined')).toBeInTheDocument()
  })

  it('shows no row for a kind that is not there', () => {
    render(<MeasureResult data={data({ wall: entry(1, 100) })} units="imperial" />)
    for (const name of [/Gates/, /Balconies/, /Pillars/, /Railings/, /Roof edges/, /Parapets/]) {
      expect(panel().queryByText(name)).toBeNull()
    }
    expect(panel().queryByText(/Surface to cover/)).toBeNull()
  })

  it('gives every kind its own row with its count, in order, after the doors', () => {
    render(<MeasureResult data={data(FULL)} units="imperial" />)
    const names = [...document.querySelectorAll('dt')].map((d) => d.textContent)
    expect(names).toEqual([
      'Walls (2)',
      'Windows (4)',
      'Doors (1)',
      'Gates (1)',
      'Balconies (1)',
      'Pillars (2)',
      'Railings (1)',
      'Roof edges (2)',
      'Parapets (1)',
    ])
  })

  it('shows a balcony, a pillar, a gate and a parapet as an area, with the band in plain words', () => {
    render(<MeasureResult data={data(FULL)} units="imperial" />)
    const balcony = within(row('Balconies (1)'))
    expect(balcony.getByText('78 sq ft')).toBeInTheDocument() // 7.2 m2
    expect(balcony.getByText('7.2 m²')).toBeInTheDocument()
    expect(balcony.getByText('about 10% either way')).toBeInTheDocument()
    expect(within(row('Pillars (2)')).getByText('65 sq ft')).toBeInTheDocument()
    expect(within(row('Gates (1)')).getByText('60 sq ft')).toBeInTheDocument()
    expect(within(row('Parapets (1)')).getByText('215 sq ft')).toBeInTheDocument()
  })

  it('shows a railing and a roof edge as a running length first, with the surface under it', () => {
    render(<MeasureResult data={data(FULL)} units="imperial" />)
    const railing = within(row('Railings (1)'))
    expect(railing.getByText('39.4 ft long')).toBeInTheDocument() // 12 m
    expect(railing.getByText('12 m')).toBeInTheDocument()
    expect(railing.getByText(/Surface to cover: 129 sq ft \(12 m²\)/)).toBeInTheDocument()
    expect(railing.getByText('about 10% either way')).toBeInTheDocument()
    const edge = within(row('Roof edges (2)'))
    expect(edge.getByText('98.4 ft long')).toBeInTheDocument() // 30 m
    expect(edge.getByText(/Surface to cover: 97 sq ft \(9 m²\)/)).toBeInTheDocument()
    // the length comes before the surface
    const text = row('Railings (1)').textContent!
    expect(text.indexOf('39.4 ft long')).toBeLessThan(text.indexOf('Surface to cover'))
  })

  it('shows metric units first for a metric project', () => {
    render(<MeasureResult data={data({ wall: entry(1, 100), railing: entry(1, 12, 0.1, 12) })} units="metric" />)
    const railing = within(row('Railings (1)'))
    expect(railing.getByText('12 m long')).toBeInTheDocument()
    expect(railing.getByText('39.4 ft')).toBeInTheDocument()
  })

  it('says what each figure means, in plain words, only for the kinds shown', () => {
    render(<MeasureResult data={data({ wall: entry(1, 100), pillar: entry(1, 3), railing: entry(1, 6, 0.1, 6) })} units="imperial" />)
    expect(panel().getByText(/A pillar is its height times its width times the faces you can paint/)).toBeInTheDocument()
    expect(panel().getByText(/A railing is its length times its height/)).toBeInTheDocument()
    expect(panel().queryByText(/A balcony is/)).toBeNull()
    expect(panel().queryByText(/jargon|soffit|fascia/i)).toBeNull()
  })

  it('still lists the parts that have no row of their own under Also counted', () => {
    render(<MeasureResult data={data({ wall: entry(1, 100), compound_wall: entry(1, 30), custom_zone: entry(2, 10) })} units="imperial" />)
    expect(panel().getByText(/Also counted: Part of a wall 2, Compound wall 1/)).toBeInTheDocument()
  })

  it('does not repeat a kind with a row under Also counted', () => {
    render(<MeasureResult data={data(FULL)} units="imperial" />)
    expect(panel().queryByText(/Also counted/)).toBeNull()
  })
})
