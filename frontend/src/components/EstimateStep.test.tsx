import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { mockApi, project, user, type Handler } from '../test/mockApi'
import { renderApp, signIn } from '../test/renderApp'

resetAfterEachTest()

const totals = {
  material: 432000,
  labour: 678900,
  preparation: 54300,
  scaffolding: 0,
  subtotal: 1165200,
  contingency: 58260,
  tax_material: 77760,
  tax_labour: 131976,
  tax: 209736,
  grand_total: 1433196,
  low: 1350000,
  high: 1520000,
  by_category: { paint: 1110900, preparation: 54300 },
}

const line = (over: Record<string, unknown> = {}) => ({
  kind: 'material',
  category: 'paint',
  description: 'Exterior emulsion, premium',
  buy: '2 × 4 L + 1 × 1 L = 9 L',
  qty: 9,
  unit: 'L',
  amount_minor: 432000,
  low_minor: 400000,
  high_minor: 460000,
  formula: '2 × ₹1,900 + 1 × ₹520 = ₹4,320',
  rate_source: 'catalogue',
  rates_updated_at: '2026-12-18T00:00:00Z',
  is_sample: true,
  ...over,
})

const estimate = (over: Record<string, unknown> = {}) => ({
  id: 'e1',
  variant_id: 'v1',
  variant_name: 'Design 1',
  created_at: '2026-12-18T10:00:00Z',
  stale: false,
  currency: 'INR',
  totals,
  warnings: [],
  assumptions: [{ code: 'SAMPLE_RATES' }, { code: 'SIDE_EXCLUDED', side: 'rear' }, { code: 'NO_SCAFFOLDING' }],
  lines: [
    line(),
    line({ kind: 'labour', description: 'Fixing Exterior emulsion', buy: null, amount_minor: 678900, formula: '45.3 m² × ₹150 = ₹6,789', unit: 'm²', qty: 45.26 }),
    line({ kind: 'preparation', category: 'preparation', description: 'Wash and dry the wall', buy: null, amount_minor: 54300, formula: '45.3 m² × ₹12 = ₹543' }),
  ],
  ...over,
})

const rateRow = (over: Record<string, unknown> = {}) => ({
  material_id: 'm1',
  slug: 'paint-exterior-premium',
  name: 'Exterior emulsion, premium',
  category: 'paint',
  unit: 'L',
  labour_unit: 'm2',
  catalogue_rate_minor: 48000,
  catalogue_labour_minor: 15000,
  catalogue_wastage_pct: 10,
  rates_updated_at: null,
  rates_source: 'sample (not real prices)',
  is_sample: true,
  rate_per_unit_minor: null,
  labour_rate_minor: null,
  wastage_pct: null,
  ...over,
})

const variants = [
  { id: 'v1', project_id: 'p1', name: 'Design 1', copied_from_id: null, assignment_count: 1 },
  { id: 'v2', project_id: 'p1', name: 'Stone', copied_from_id: null, assignment_count: 1 },
]

function setup(extra: Record<string, Handler> = {}, vs = variants) {
  signIn(user)
  return mockApi({
    'GET /projects/p1': () => ({ body: project() }),
    'GET /projects/p1/variants': () => ({ body: vs }),
    'GET /variants/v1/estimate': () => ({ body: estimate() }),
    'GET /projects/p1/rate-overrides': () => ({ body: { rows: [rateRow()] } }),
    'GET /projects/p1/estimates/compare?variants=v1,v2': () => ({
      body: {
        variants: [
          { variant_id: 'v1', name: 'Design 1', totals },
          { variant_id: 'v2', name: 'Stone', totals: { ...totals, grand_total: 3000000, by_category: { stone_cladding: 2500000, preparation: 0 } } },
        ],
        categories: ['paint', 'preparation', 'stone_cladding'],
      },
    }),
    ...extra,
  })
}

async function open() {
  renderApp('/projects/p1')
  fireEvent.click(await screen.findByRole('button', { name: /7\. Estimate/ }))
  return screen.findByRole('region', { name: 'Estimate' })
}

describe('Estimate', () => {
  it('always says it is advisory, and shows the total with its range', async () => {
    setup()
    await open()
    expect(await screen.findByRole('note')).toHaveTextContent('Advisory estimate, not a quotation')
    expect(screen.getAllByText('₹14,331.96').length).toBeGreaterThan(0)
    expect(screen.getByText(/Could be ₹13,500 to ₹15,200/)).toBeInTheDocument()
  })

  it('groups the lines by category and shows the working of each', async () => {
    setup()
    await open()
    const paint = await screen.findByRole('region', { name: 'Paint' })
    expect(within(paint).getByText('Exterior emulsion, premium')).toBeInTheDocument()
    expect(within(paint).getByText('2 × ₹1,900 + 1 × ₹520 = ₹4,320')).toBeInTheDocument()
    expect(within(paint).getByText(/Rate: sample value/)).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Preparation' })).toHaveTextContent('Wash and dry the wall')
  })

  it('lists what the estimate assumes', async () => {
    setup()
    await open()
    const list = await screen.findByRole('region', { name: 'What this estimate assumes' })
    expect(within(list).getByText(/sample values, not real prices/)).toBeInTheDocument()
    expect(within(list).getByText('The rear of the house is left out.'.replace('rear', 'back'))).toBeInTheDocument()
    expect(within(list).getByText(/Scaffolding is not included/)).toBeInTheDocument()
  })

  it('works out the first estimate when there is none', async () => {
    const api = setup({
      'GET /variants/v1/estimate': () => ({ body: null }),
      'POST /variants/v1/estimate': () => ({ status: 201, body: estimate() }),
    })
    await open()
    fireEvent.click(await screen.findByRole('button', { name: 'Work out the estimate' }))
    await waitFor(() => expect(api.calls.some((c) => c.method === 'POST')).toBe(true))
    expect(await screen.findByText('Most likely total')).toBeInTheDocument()
  })

  it('marks an old estimate out of date and offers to update it', async () => {
    const api = setup({
      'GET /variants/v1/estimate': () => ({ body: estimate({ stale: true }) }),
      'POST /variants/v1/estimate': () => ({ body: estimate() }),
    })
    await open()
    expect(await screen.findByText('Out of date')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Update estimate' }))
    await waitFor(() => expect(api.calls.some((c) => c.method === 'POST')).toBe(true))
  })

  it('saves an edited rate in paise after a pause and works the estimate out again', async () => {
    const api = setup({
      'PUT /projects/p1/rate-overrides': () => ({ body: { rows: [rateRow({ rate_per_unit_minor: 60000 })] } }),
      'POST /variants/v1/estimate': () => ({ status: 201, body: estimate() }),
    })
    await open()
    const input = await screen.findByLabelText('Price per L for Exterior emulsion, premium')
    expect(input).toHaveAttribute('placeholder', '480') // the catalogue's figure
    fireEvent.change(input, { target: { value: '600' } })

    await waitFor(() => expect(api.calls.some((c) => c.method === 'PUT')).toBe(true), { timeout: 3000 })
    expect(api.calls.find((c) => c.method === 'PUT')?.body).toEqual({
      overrides: [{ material_id: 'm1', rate_per_unit_minor: 60000, labour_rate_minor: null, wastage_pct: null }],
    })
    await waitFor(() => expect(api.calls.some((c) => c.method === 'POST')).toBe(true))
    expect(await screen.findByText('your rates')).toBeInTheDocument()
  })

  it('compares designs side by side', async () => {
    setup()
    await open()
    const compare = await screen.findByRole('region', { name: 'Compare designs' })
    expect(within(compare).getByRole('columnheader', { name: 'Stone' })).toBeInTheDocument()
    expect(within(compare).getByText('Stone cladding')).toBeInTheDocument()
    expect(within(compare).getByText('₹30,000')).toBeInTheDocument()
  })

  it('asks for a design first when there is none', async () => {
    setup({}, [])
    renderApp('/projects/p1')
    fireEvent.click(await screen.findByRole('button', { name: /7\. Estimate/ }))
    expect(await screen.findByText(/Make a design and choose materials in step 5 first/)).toBeInTheDocument()
  })
})
