import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { image, mockApi, project, user, type Handler } from '../test/mockApi'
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

  it('does not open before a wall is outlined and measured, and says which step to finish', async () => {
    setup({
      'GET /projects/p1/images': () => ({ body: [image()] }),
      'GET /projects/p1/measurements': () => ({ body: { ...measurements, sides: [], totals: {} } }),
    })
    renderApp('/projects/p1')
    const step = await screen.findByRole('button', { name: /5\. Choose materials, locked: Finish step 3 first/ })
    expect(step).toBeDisabled()
  })
})


// ---------------------------------------------------------------- the design tabs, the photo, Phase 11 guidance

const twoDesigns = [variant(), variant({ id: 'v2', name: 'Warm tones' })]

const assigned = (...ids: [string, string][]) => ({
  project_version: 3,
  warnings: [],
  assignments: ids.map(([region, material], n) => ({ id: `a${n}`, region_id: region, side_id: null, material_id: material, options: {} })),
})

const rule = (over: Record<string, unknown> = {}) => ({
  material_id: 'm-paint',
  slug: 'paint-exterior-premium',
  name: 'Exterior emulsion, premium',
  category: 'paint',
  score: 72,
  verdict: 'good',
  verdict_label: 'Good choice',
  pros: ['Resists salty, damp air better than ordinary paint.'],
  cons: ['Repaint every 8 years.'],
  warnings: [],
  ...over,
})

const slateRule = rule({
  material_id: 'm-stone',
  slug: 'stone-slate',
  name: 'Natural slate',
  category: 'stone_cladding',
  score: 30,
  verdict: 'caution',
  verdict_label: 'Think twice',
  pros: ['Dense slate takes salty air well.'],
  cons: ['Very heavy.'],
  warnings: [{ code: 'HEAVY_MATERIAL_CHECK_STRUCTURE', message: 'Slate is very heavy: check the wall can carry it.', severity: 'caution' }],
})

const part = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  region_id: id,
  side_id: null,
  side: 'Front',
  label: 'wall',
  label_name: 'Wall',
  name,
  note: null,
  recommendations: [rule()],
  assigned: null,
  ...over,
})

const designGuidance = (over: Record<string, unknown> = {}) => ({
  variant_id: 'v1',
  project_id: 'p1',
  project_version: 3,
  climate: 'coastal',
  climate_name: 'Near the sea',
  climate_about: 'Salty air, damp and strong sun.',
  climate_chosen: true,
  storeys: 1,
  parts: [],
  warnings: [],
  ...over,
})

const warn = (over: Record<string, unknown> = {}) => ({
  code: 'MILD_STEEL_RUSTS_NEAR_SEA',
  message: 'Mild steel rusts near the sea.',
  severity: 'caution',
  part: 'Front: Wall 2',
  region_id: 'r2',
  side_id: null,
  material: 'Mild steel',
  slug: 'metal-railing-ms',
  ...over,
})

describe('Choose materials: designs and the photo', () => {
  it('asks before deleting a design, and only deletes when confirmed', async () => {
    let deleted = 0
    setup({
      'GET /projects/p1/variants': () => ({ body: twoDesigns }),
      'DELETE /variants/v1': () => {
        deleted += 1
        return { status: 204 }
      },
    })
    await open()
    fireEvent.click(await screen.findByRole('button', { name: 'Delete this design' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete "Design 1"?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(deleted).toBe(0)

    fireEvent.click(screen.getByRole('button', { name: 'Delete this design' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete design' }))
    await waitFor(() => expect(deleted).toBe(1))
  })

  it('keeps the design tabs and the header switcher in step', async () => {
    setup({ 'GET /projects/p1/variants': () => ({ body: twoDesigns }) })
    await open()
    fireEvent.click(await screen.findByRole('tab', { name: 'Warm tones' }))
    await waitFor(() => expect(screen.getByLabelText('Design in use')).toHaveValue('v2'))
    expect(screen.getByRole('tab', { name: 'Warm tones' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.change(screen.getByLabelText('Design in use'), { target: { value: 'v1' } })
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Design 1' })).toHaveAttribute('aria-selected', 'true'))
  })

  it('tints the photo with the chosen colours and dashes a part with no material', async () => {
    setup({
      'GET /projects/p1/images': () => ({ body: [image()] }),
      'GET /images/i1/regions': () => ({
        body: {
          project_version: 3,
          regions: [
            { id: 'r1', label: 'wall', geometry_type: 'polygon', points: [[0, 0], [600, 0], [600, 400], [0, 400]], z_order: 0, plane_id: null, attributes: {} },
            { id: 'r2', label: 'wall', geometry_type: 'polygon', points: [[600, 0], [1000, 0], [1000, 400], [600, 400]], z_order: 1, plane_id: null, attributes: {} },
            { id: 'r3', label: 'window', geometry_type: 'polygon', points: [[100, 100], [200, 100], [200, 200], [100, 200]], z_order: 2, plane_id: null, attributes: {} },
          ],
        },
      }),
      'GET /variants/v1/assignments': () => ({
        body: {
          project_version: 3,
          warnings: [],
          assignments: [{ id: 'a1', region_id: 'r1', side_id: null, material_id: 'm-paint', options: { colour_hex: '#B65C3A', colour_name: 'Terracotta' } }],
        },
      }),
    })
    await open()
    const photo = await screen.findByRole('region', { name: 'House photo' })
    await waitFor(() => expect(photo.querySelector('[data-part="r1"]')).not.toBeNull())

    const tinted = photo.querySelector('[data-part="r1"] path[data-state]')
    expect(tinted).toHaveAttribute('fill', '#B65C3A')
    expect(tinted?.getAttribute('d')).toContain('M100 100') // the window is cut out of the wall
    const bare = photo.querySelector('[data-part="r2"] path[data-state]')
    expect(bare).toHaveAttribute('data-state', 'empty')
    expect(bare).toHaveAttribute('stroke-dasharray')
    expect(photo.querySelector('[data-part="r3"]')).toBeNull() // windows are not parts

    // the part under the pointer in the list is named on the photo
    fireEvent.pointerEnter(screen.getByRole('list', { name: 'Parts of the house' }).querySelectorAll('li')[0])
    expect(within(photo).getByText('Front: Wall 1: Exterior emulsion, premium')).toBeInTheDocument()

    // clicking a part on the photo opens its picker
    fireEvent.click(photo.querySelector('[data-part="r2"]') as Element)
    expect(await screen.findByRole('region', { name: 'Materials for Front: Wall 2' })).toBeInTheDocument()
  })
})

describe('Choose materials: guidance (Phase 11)', () => {
  it('puts a verdict on each chosen material and sums up the warnings, worst first', async () => {
    setup({
      'GET /variants/v1/assignments': () => ({ body: assigned(['r1', 'm-paint'], ['r2', 'm-stone']) }),
      'GET /variants/v1/guidance': () => ({
        body: designGuidance({
          parts: [
            part('r1', 'Front: Wall 1', { assigned: { ...rule(), options: {} }, recommendations: [rule(), slateRule] }),
            part('r2', 'Front: Wall 2', { assigned: { ...slateRule, options: {} }, recommendations: [rule()] }),
          ],
          warnings: [
            warn({ code: 'WPC_NEEDS_CARE_IN_WET_WEATHER', message: 'Boards need care in wet weather.', severity: 'note', part: 'Front: Wall 1', region_id: 'r1', material: 'Exterior emulsion, premium' }),
            warn(),
          ],
        }),
      }),
    })
    await open()
    const rows = within(screen.getByRole('list', { name: 'Parts of the house' })).getAllByRole('listitem')
    expect(await within(rows[0]).findByText('Good choice')).toBeInTheDocument()
    expect(await within(rows[1]).findByText('Think twice')).toBeInTheDocument()

    const summary = await screen.findByText('2 things to check in this design')
    expect(summary).toBeInTheDocument()
    expect(screen.getByText('1 to think twice about, 1 to look after')).toBeInTheDocument()
    const things = screen.getByRole('list', { name: 'Things to check' })
    const items = within(things).getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Mild steel rusts near the sea.') // worst first
    expect(items[1]).toHaveTextContent('Boards need care in wet weather.')
    expect(things.textContent).not.toMatch(/MILD_STEEL|WPC_NEEDS/) // the code is never shown
  })

  it('says nothing is wrong when the rules found nothing', async () => {
    setup({
      'GET /variants/v1/assignments': () => ({ body: assigned(['r1', 'm-paint']) }),
      'GET /variants/v1/guidance': () => ({ body: designGuidance({ parts: [part('r1', 'Front: Wall 1', { assigned: { ...rule(), options: {} } })] }) }),
    })
    await open()
    expect(await screen.findByText('No concerns about the materials you chose')).toBeInTheDocument()
  })

  it('does not list a warning that What to buy already shows', async () => {
    setup({
      'GET /variants/v1/assignments': () => ({ body: assigned(['r1', 'm-stone']) }),
      'GET /variants/v1/quantities': () => ({
        body: {
          ...emptyQuantities,
          purchase_list: [
            { material: { slug: 'stone-slate', name: 'Natural slate', category: 'stone_cladding', unit: 'm2', swatch_hex: null }, colour_hex: null, colour_name: null, tile_size: null, required: { qty: 45, low: 40, high: 50, unit: 'm²' }, purchase_text: '45 m²', lines: 1 },
          ],
          warnings: [{ code: 'HEAVY_MATERIAL_CHECK_STRUCTURE', material: 'Natural slate' }],
        },
      }),
      'GET /variants/v1/guidance': () => ({
        body: designGuidance({
          parts: [part('r1', 'Front: Wall 1', { assigned: { ...slateRule, options: {} } })],
          warnings: [
            warn({ code: 'HEAVY_MATERIAL_CHECK_STRUCTURE', message: 'Slate is very heavy: check the wall can carry it.', part: 'Front: Wall 1', region_id: 'r1', material: 'Natural slate' }),
            warn({ code: 'ROUGH_SURFACE_HOLDS_DUST', message: 'Rough stone holds dust.', severity: 'note', part: 'Front: Wall 1', region_id: 'r1', material: 'Natural slate' }),
          ],
        }),
      }),
    })
    await open()
    const things = await screen.findByRole('list', { name: 'Things to check' })
    expect(things).toHaveTextContent('Rough stone holds dust.')
    expect(screen.queryByText('Slate is very heavy: check the wall can carry it.')).not.toBeInTheDocument()
    // the quantities one is still there, once
    expect(await screen.findAllByText(/Natural slate is heavy/)).toHaveLength(1)
    expect(screen.getByText('1 thing to check in this design')).toBeInTheDocument()
  })

  it('points to What to buy when that is the only place a warning is shown', async () => {
    setup({
      'GET /variants/v1/assignments': () => ({ body: assigned(['r1', 'm-stone']) }),
      'GET /variants/v1/quantities': () => ({ body: { ...emptyQuantities, warnings: [{ code: 'HEAVY_MATERIAL_CHECK_STRUCTURE', material: 'Natural slate' }] } }),
      'GET /variants/v1/guidance': () => ({
        body: designGuidance({
          parts: [part('r1', 'Front: Wall 1', { assigned: { ...slateRule, options: {} } })],
          warnings: [warn({ code: 'HEAVY_MATERIAL_CHECK_STRUCTURE', part: 'Front: Wall 1', region_id: 'r1', material: 'Natural slate' })],
        }),
      }),
    })
    await open()
    expect(await screen.findByText(/listed under What to buy/)).toBeInTheDocument()
    expect(screen.queryByText('No concerns about the materials you chose')).not.toBeInTheDocument()
  })

  it('suggests up to three materials for a part and opens the picker on the one clicked', async () => {
    setup({
      'GET /variants/v1/guidance': () => ({
        body: designGuidance({ parts: [part('r1', 'Front: Wall 1', { recommendations: [rule(), slateRule, rule({ slug: 'x', name: 'Third', material_id: 'm3', pros: ['A third reason.'] })] })] }),
      }),
    })
    await open()
    const strip = await screen.findByRole('group', { name: 'Suggested for Front: Wall 1' })
    expect(within(strip).getAllByRole('button')).toHaveLength(3)
    expect(within(strip).getByText('Resists salty, damp air better than ordinary paint.')).toBeInTheDocument()
    fireEvent.click(within(strip).getByRole('button', { name: /Natural slate/ }))
    const picker = await screen.findByRole('region', { name: 'Materials for Front: Wall 1' })
    expect(within(picker).getByRole('radio', { name: 'Natural slate' })).toBeChecked()
    // the list of parts makes way for the picker, and comes back on Close
    expect(screen.queryByRole('list', { name: 'Parts of the house' })).not.toBeInTheDocument()
    fireEvent.click(within(picker).getByRole('button', { name: 'Close' }))
    expect(await screen.findByRole('list', { name: 'Parts of the house' })).toBeInTheDocument()
  })

  it('does not suggest the material already in use, and leaves a part with a good choice alone', async () => {
    setup({
      'GET /variants/v1/assignments': () => ({ body: assigned(['r1', 'm-paint'], ['r2', 'm-stone']) }),
      'GET /variants/v1/guidance': () => ({
        body: designGuidance({
          parts: [
            part('r1', 'Front: Wall 1', { assigned: { ...rule(), options: {} }, recommendations: [rule(), slateRule] }),
            part('r2', 'Front: Wall 2', { assigned: { ...slateRule, options: {} }, recommendations: [rule(), slateRule] }),
          ],
        }),
      }),
    })
    await open()
    await screen.findByText('Think twice')
    expect(screen.queryByRole('group', { name: 'Suggested for Front: Wall 1' })).not.toBeInTheDocument()
    const strip = screen.getByRole('group', { name: 'Suggested for Front: Wall 2' })
    expect(within(strip).getAllByRole('button')).toHaveLength(1)
    expect(within(strip).getByRole('button', { name: /Exterior emulsion/ })).toBeInTheDocument()
  })

  it('shows a part\'s note when it has nothing to suggest', async () => {
    setup({
      'GET /variants/v1/guidance': () => ({
        body: designGuidance({ parts: [part('r1', 'Front: Wall 1', { recommendations: [], note: 'The catalogue has no materials for this part yet.' })] }),
      }),
    })
    await open()
    expect(await screen.findByText('The catalogue has no materials for this part yet.')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: /Suggested for/ })).not.toBeInTheDocument()
  })

  it('nudges the person to choose a climate, and shows the climate once it is chosen', async () => {
    setup({
      'GET /variants/v1/guidance': () => ({
        body: designGuidance({ climate: 'none', climate_name: 'Not chosen', climate_chosen: false, climate_about: 'The advice is general.' }),
      }),
    })
    await open()
    expect(await screen.findByText('Choose your climate for better advice')).toBeInTheDocument()
    expect(screen.getByText('The advice is general.')).toBeInTheDocument()
    expect(screen.queryByText('Near the sea')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Choose your climate' }))
    expect(await screen.findByText('Step 1 of 8')).toBeInTheDocument()
  })

  it('shows the project climate next to the parts', async () => {
    setup({ 'GET /variants/v1/guidance': () => ({ body: designGuidance() }) })
    await open()
    expect(await screen.findByText('Near the sea')).toBeInTheDocument()
    expect(screen.queryByText('Choose your climate for better advice')).not.toBeInTheDocument()
  })

  it('works without any advice when the guidance cannot be loaded', async () => {
    setup() // the guidance routes are not mocked: they answer 404
    await open()
    expect(within(screen.getByRole('list', { name: 'Parts of the house' })).getAllByRole('listitem')).toHaveLength(3)
    expect(screen.queryByText(/things to check/)).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: /Suggested for/ })).not.toBeInTheDocument()
  })

  it('ranks the picker by the rules and shows the pros, cons and warnings of the material picked', async () => {
    const api = setup({
      'GET /projects/p1/guidance/materials?label=wall': () => ({
        body: {
          label: 'wall',
          label_name: 'Wall',
          climate: 'coastal',
          climate_name: 'Near the sea',
          climate_about: 'Salty air.',
          climate_chosen: true,
          storeys: 1,
          note: null,
          materials: [rule(), slateRule],
        },
      }),
    })
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Choose material for Front: Wall 1' }))
    const picker = await screen.findByRole('region', { name: 'Materials for Front: Wall 1' })
    await waitFor(() => expect(within(picker).getAllByText('Think twice').length).toBeGreaterThan(0))
    expect(api.calls.some((c) => c.path === '/projects/p1/guidance/materials?label=wall')).toBe(true)
    expect(within(picker).getByText(/advice for near the sea, 1 storey/)).toBeInTheDocument()

    // the cards say how good each one is, in one line
    const slate = within(picker).getByRole('radio', { name: 'Natural slate' })
    expect(slate.closest('div')?.parentElement).toHaveTextContent('Slate is very heavy: check the wall can carry it.')
    expect(within(picker).getByText('Good choice')).toBeInTheDocument()

    fireEvent.click(slate)
    expect(within(picker).getByRole('list', { name: 'In favour of Natural slate' })).toHaveTextContent('Dense slate takes salty air well.')
    expect(within(picker).getByRole('list', { name: 'Against Natural slate' })).toHaveTextContent('Very heavy.')
    expect(within(picker).getByRole('list', { name: 'Warnings' })).toHaveTextContent('Slate is very heavy: check the wall can carry it.')
  })

  it('filters the picker by kind of material', async () => {
    setup()
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Choose material for Front: Wall 1' }))
    const picker = await screen.findByRole('region', { name: /Materials for/ })
    expect(within(picker).getByRole('radio', { name: /Exterior emulsion/ })).toBeInTheDocument()
    fireEvent.click(within(picker).getByRole('button', { name: 'Stone cladding' }))
    expect(within(picker).queryByRole('radio', { name: /Exterior emulsion/ })).not.toBeInTheDocument()
    expect(within(picker).getByRole('radio', { name: 'Natural slate' })).toBeInTheDocument()
    fireEvent.click(within(picker).getByRole('button', { name: 'All' }))
    expect(within(picker).getByRole('radio', { name: /Exterior emulsion/ })).toBeInTheDocument()
  })

  it('asks for the guidance again after a material is saved', async () => {
    let fetched = 0
    setup({
      'GET /variants/v1/guidance': () => {
        fetched += 1
        return { body: designGuidance() }
      },
      'PUT /variants/v1/assignments': () => ({ body: assigned(['r1', 'm-paint']) }),
    })
    await open()
    await waitFor(() => expect(fetched).toBeGreaterThan(0))
    const before = fetched
    fireEvent.click(screen.getByRole('button', { name: 'Choose material for Front: Wall 1' }))
    const picker = await screen.findByRole('region', { name: /Materials for/ })
    fireEvent.click(within(picker).getByRole('radio', { name: /Exterior emulsion/ }))
    fireEvent.click(within(picker).getByRole('button', { name: 'Use this material' }))
    await waitFor(() => expect(fetched).toBeGreaterThan(before))
  })
})
