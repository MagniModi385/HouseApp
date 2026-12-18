import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { mockApi, project, user, type Handler } from '../test/mockApi'
import { renderApp, signIn } from '../test/renderApp'

resetAfterEachTest()

const material = (over: Record<string, unknown> = {}) => ({
  id: 'm-paint',
  slug: 'paint-exterior-premium',
  name: 'Exterior emulsion, premium',
  category: 'paint',
  applicable_labels: ['wall', 'custom_zone'],
  calc_method: 'coverage',
  unit: 'L',
  default_coats: 2,
  tile_sizes: [],
  durability_years: 8,
  maintenance: 'Wash once a year.',
  suitability: 'Good for rain.',
  weight_kg_m2: 0.3,
  swatch_hex: '#EBD9B4',
  colours: [
    { name: 'Terracotta', hex: '#B65C3A' },
    { name: 'Sage green', hex: '#9CAF88' },
  ],
  is_sample: true,
  ...over,
})

const stone = material({
  id: 'm-stone',
  slug: 'stone-slate',
  name: 'Natural slate',
  category: 'stone_cladding',
  calc_method: 'area',
  unit: 'm2',
  colours: [],
})

const region = (id: string, label: string, area: number) => ({
  id,
  label,
  geometry_type: 'polygon',
  measured: true,
  note: null,
  gross_m2: area,
  openings_m2: 0,
  net_m2: area,
  length_m: null,
  area_m2: area,
  area_low_m2: area * 0.95,
  area_high_m2: area * 1.05,
})

const totals = (area: number) => ({ wall: { count: 1, area_m2: area, area_low_m2: area, area_high_m2: area, length_m: 0 } })

const measurements = {
  project_version: 3,
  units: {},
  sides: [
    {
      id: 's1',
      name: 'front',
      mode: 'photo',
      copy_of: null,
      planes: [
        {
          id: 'pl1',
          name: 'Front wall',
          status: 'calibrated',
          method: 'A',
          uncertainty_x: 0.03,
          oblique: false,
          regions: [region('r1', 'wall', 45), region('r2', 'wall', 20), region('r3', 'window', 3)],
        },
      ],
      totals: totals(65),
      warnings: [],
    },
    {
      id: 's2',
      name: 'left',
      mode: 'manual',
      copy_of: null,
      planes: [],
      totals: totals(28),
      warnings: [],
    },
  ],
  totals: totals(93),
  warnings: [],
}

const variant = (over: Record<string, unknown> = {}) => ({
  id: 'v1',
  project_id: 'p1',
  name: 'Design 1',
  copied_from_id: null,
  assignment_count: 0,
  ...over,
})

const emptyQuantities = { project_version: 3, lines: [], purchase_list: [], warnings: [] }

function setup(extra: Record<string, Handler> = {}) {
  signIn(user)
  return mockApi({
    'GET /projects/p1': () => ({ body: project({ version: 3 }) }),
    'GET /materials': () => ({ body: [material(), stone] }),
    'GET /projects/p1/measurements': () => ({ body: measurements }),
    'GET /projects/p1/variants': () => ({ body: [variant()] }),
    'GET /variants/v1/assignments': () => ({ body: { project_version: 3, assignments: [], warnings: [] } }),
    'GET /variants/v1/quantities': () => ({ body: emptyQuantities }),
    ...extra,
  })
}

async function open() {
  renderApp('/projects/p1')
  fireEvent.click(await screen.findByRole('button', { name: /5\. Choose materials/ }))
  return screen.findByRole('list', { name: 'Parts of the house' })
}

describe('Choose materials', () => {
  it('lists the parts that can take a material, with their areas, and hides windows', async () => {
    setup()
    const list = await open()
    const rows = within(list).getAllByRole('listitem')
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('Front: Wall 1'),
      expect.stringContaining('Front: Wall 2'),
      expect.stringContaining('Left side: whole wall (size you typed)'),
    ])
    expect(rows[0]).toHaveTextContent('484 sq ft')
    expect(screen.queryByText(/Window/)).not.toBeInTheDocument()
  })

  it('makes the first design when the project has none', async () => {
    let created = 0
    setup({
      'GET /projects/p1/variants': () => ({ body: created ? [variant()] : [] }),
      'POST /projects/p1/variants': () => {
        created += 1
        return { status: 201, body: variant() }
      },
    })
    await open()
    await waitFor(() => expect(created).toBe(1))
    expect(await screen.findByRole('tab', { name: 'Design 1' })).toBeInTheDocument()
  })

  it('saves a material with its colour and the project version', async () => {
    const api = setup({
      'PUT /variants/v1/assignments': () => ({
        body: {
          project_version: 4,
          assignments: [
            { id: 'a1', region_id: 'r1', side_id: null, material_id: 'm-paint', options: { colour_hex: '#B65C3A', colour_name: 'Terracotta', coats: 3 } },
          ],
          warnings: [],
        },
      }),
    })
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Choose material for Front: Wall 1' }))
    const picker = await screen.findByRole('region', { name: 'Materials for Front: Wall 1' })
    fireEvent.click(within(picker).getByRole('radio', { name: /Exterior emulsion/ }))
    fireEvent.click(within(picker).getByRole('button', { name: 'Terracotta' }))
    fireEvent.change(within(picker).getByLabelText('Coats'), { target: { value: '3' } })
    fireEvent.click(within(picker).getByRole('button', { name: 'Use this material' }))

    await waitFor(() => expect(api.calls.some((c) => c.method === 'PUT')).toBe(true))
    expect(api.calls.find((c) => c.method === 'PUT')?.body).toEqual({
      version: 3,
      assignments: [
        { region_id: 'r1', side_id: null, material_id: 'm-paint', options: { colour_hex: '#B65C3A', colour_name: 'Terracotta', coats: 3 } },
      ],
    })
    expect(await screen.findByText('Terracotta')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /Materials for/ })).not.toBeInTheDocument()
  })

  it('can use one material for every wall', async () => {
    const api = setup({
      'PUT /variants/v1/assignments': () => ({ body: { project_version: 4, assignments: [], warnings: [] } }),
    })
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Choose material for Front: Wall 1' }))
    const picker = await screen.findByRole('region', { name: /Materials for/ })
    fireEvent.click(within(picker).getByRole('radio', { name: /Exterior emulsion/ }))
    fireEvent.click(within(picker).getByLabelText(/Use this for all 3 walls/))
    fireEvent.click(within(picker).getByRole('button', { name: 'Use this material' }))

    await waitFor(() => expect(api.calls.some((c) => c.method === 'PUT')).toBe(true))
    const body = api.calls.find((c) => c.method === 'PUT')?.body as { assignments: { region_id: string | null; side_id: string | null }[] }
    expect(body.assignments.map((a) => a.region_id ?? a.side_id)).toEqual(['r1', 'r2', 's2'])
  })

  it('only offers materials that suit the part', async () => {
    setup({ 'GET /materials': () => ({ body: [material({ applicable_labels: ['pillar'] }), { ...stone, applicable_labels: ['wall'] }] }) })
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Choose material for Front: Wall 1' }))
    const picker = await screen.findByRole('region', { name: /Materials for/ })
    expect(within(picker).getByRole('radio', { name: /Natural slate/ })).toBeInTheDocument()
    expect(within(picker).queryByRole('radio', { name: /Exterior emulsion/ })).not.toBeInTheDocument()
  })

  it('shows what to buy and the warnings', async () => {
    setup({
      'GET /variants/v1/assignments': () => ({
        body: { project_version: 3, assignments: [{ id: 'a1', region_id: 'r1', side_id: null, material_id: 'm-paint', options: {} }], warnings: [] },
      }),
      'GET /variants/v1/quantities': () => ({
        body: {
          project_version: 3,
          lines: [
            { id: 'l1', kind: 'material', side: 'front', label: 'wall', copied_from: null, material: { name: 'Exterior emulsion, premium' }, working: '45 m² × 2 coats ÷ 12 m²/L × 1.1 = 8.3 L → 2 × 4 L + 1 × 1 L = 9 L', note: null },
          ],
          purchase_list: [
            { material: { slug: 'paint-exterior-premium', name: 'Exterior emulsion, premium', category: 'paint', unit: 'L', swatch_hex: '#EBD9B4' }, colour_hex: null, colour_name: null, tile_size: null, required: { qty: 8.2971, low: 7.9, high: 8.7, unit: 'L' }, purchase_text: '2 × 4 L + 1 × 1 L = 9 L', lines: 1 },
          ],
          warnings: [{ code: 'BARE_BRICK_NEEDS_PLASTER' }, { code: 'HEAVY_MATERIAL_CHECK_STRUCTURE', material: 'Natural slate' }],
        },
      }),
    })
    await open()
    const list = await screen.findByRole('region', { name: 'What to buy' })
    expect(within(list).getByText('8.3 L')).toBeInTheDocument()
    expect(within(list).getByText('2 × 4 L + 1 × 1 L = 9 L')).toBeInTheDocument()
    expect(within(list).getByText(/Bare brick needs plastering first/)).toBeInTheDocument()
    expect(within(list).getByText(/Natural slate is heavy/)).toBeInTheDocument()
    expect(within(list).getByText(/45 m² × 2 coats/)).toBeInTheDocument()
  })

  it('copies a design and switches to it', async () => {
    const api = setup({
      'POST /projects/p1/variants': () => ({ status: 201, body: variant({ id: 'v2', name: 'Design 1 copy', copied_from_id: 'v1' }) }),
    })
    await open()
    fireEvent.click(await screen.findByRole('button', { name: 'Copy this design' }))
    await waitFor(() => expect(api.calls.find((c) => c.method === 'POST')).toBeTruthy())
    expect(api.calls.find((c) => c.method === 'POST')?.body).toEqual({ name: 'Design 1 copy', copy_from_id: 'v1' })
  })

  it('says what to do when nothing is outlined yet', async () => {
    setup({ 'GET /projects/p1/measurements': () => ({ body: { ...measurements, sides: [], totals: {} } }) })
    renderApp('/projects/p1')
    fireEvent.click(await screen.findByRole('button', { name: /5\. Choose materials/ }))
    expect(await screen.findByText(/Nothing to put materials on yet/)).toBeInTheDocument()
  })
})
