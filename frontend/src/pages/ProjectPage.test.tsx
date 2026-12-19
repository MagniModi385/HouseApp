import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { image, mockApi, project, user, type Handler } from '../test/mockApi'
import { renderApp, signIn } from '../test/renderApp'

resetAfterEachTest()

const totalsEntry = (area_m2: number) => ({
  count: 1,
  area_m2,
  area_low_m2: area_m2 * 0.95,
  area_high_m2: area_m2 * 1.05,
  length_m: 0,
})

const measurements = (wallM2: number, extra: { warnings?: { code: string }[]; regions?: number } = {}) => ({
  project_version: 1,
  sides: [
    {
      id: 's1',
      name: 'front',
      mode: 'photo',
      copy_of: null,
      planes: [
        {
          id: 'pl1',
          name: 'Front',
          status: 'calibrated',
          method: 'A',
          uncertainty_x: 0.02,
          oblique: false,
          regions: Array.from({ length: extra.regions ?? 1 }, (_, n) => ({
            id: `r${n}`,
            label: 'wall',
            measured: true,
            note: null,
            gross_m2: wallM2,
            openings_m2: 0,
            net_m2: wallM2,
            length_m: null,
            area_m2: wallM2,
            area_low_m2: wallM2,
            area_high_m2: wallM2,
          })),
        },
      ],
      totals: {},
      warnings: [],
    },
  ],
  totals: wallM2 > 0 ? { wall: totalsEntry(wallM2) } : {},
  warnings: extra.warnings ?? [],
})

const design = (over: Record<string, unknown> = {}) => ({
  id: 'v1',
  project_id: 'p1',
  name: 'Design 1',
  copied_from_id: null,
  assignment_count: 1,
  ...over,
})

const estimateTotals = { grand_total: 12345600, low: 11000000, high: 13700000 }

const estimate = (over: Record<string, unknown> = {}) => ({
  id: 'e1',
  variant_id: 'v1',
  variant_name: 'Design 1',
  created_at: '2026-12-18T10:00:00Z',
  stale: false,
  lines: [],
  totals: { ...estimateTotals },
  assumptions: [],
  warnings: [],
  currency: 'INR',
  ...over,
})

const madePreview = {
  image_id: 'i1',
  filename: 'front.jpg',
  side: 'front',
  original_url: 'http://s3/original.jpg',
  has_materials: true,
  render: { status: 'succeeded', stale: false },
}

/** A project that has gone through the whole flow, with room to change one thing. */
function finished(extra: Record<string, Handler> = {}) {
  return {
    'GET /projects/p1': () => ({ body: project() }),
    'GET /projects/p1/images': () => ({ body: [image()] }),
    'GET /projects/p1/measurements': () => ({ body: measurements(100) }),
    'GET /projects/p1/variants': () => ({ body: [design()] }),
    'GET /variants/v1/estimate': () => ({ body: estimate() }),
    'GET /variants/v1/renders?light=left': () => ({ body: [madePreview] }),
    'GET /projects/p1/reports': () => ({ body: [] }),
    ...extra,
  }
}

/** The step rail, once the project has opened. */
const rail = async () => within(await screen.findByRole('navigation', { name: 'Steps' }))

describe('Project page', () => {
  it('shows the steps, with all eight open', async () => {
    signIn(user)
    mockApi({ 'GET /projects/p1': () => ({ body: project() }) })
    renderApp('/projects/p1')

    expect(await screen.findByRole('heading', { name: 'Our house' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /1\. Project details/ })).toBeEnabled()
    expect(screen.getByRole('button', { name: /2\. Upload photos/ })).toBeEnabled()
    expect(screen.getByRole('button', { name: /4\. Measure/ })).toBeEnabled()
    expect(screen.getByRole('button', { name: /5\. Choose materials/ })).toBeEnabled()
    expect(screen.getByRole('button', { name: /6\. Preview/ })).toBeEnabled()
    expect(screen.getByRole('button', { name: /7\. Estimate/ })).toBeEnabled()
    expect(screen.getByRole('button', { name: /8\. Report/ })).toBeEnabled()
  })

  it('saves the details with the version it loaded', async () => {
    signIn(user)
    const { calls } = mockApi({
      'GET /projects/p1': () => ({ body: project({ version: 2 }) }),
      'PATCH /projects/p1': () => ({ body: project({ version: 3, storeys: 2 }) }),
      'GET /projects': () => ({ body: [] }),
    })
    renderApp('/projects/p1')

    fireEvent.change(await screen.findByLabelText('Number of storeys'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Saved')
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({
      version: 2,
      name: 'Our house',
      storeys: 2,
      surface_condition: 'painted_good',
      display_units: 'imperial',
    })
  })

  it('says so when the project changed in another window', async () => {
    signIn(user)
    mockApi({
      'GET /projects/p1': () => ({ body: project() }),
      'PATCH /projects/p1': () => ({
        status: 409,
        body: { error_code: 'VERSION_CONFLICT', message: 'changed' },
      }),
    })
    renderApp('/projects/p1')

    fireEvent.click(await screen.findByRole('button', { name: 'Save' }))
    expect(await screen.findByText('This project changed in another window.')).toBeInTheDocument()
  })

  it('handles a project that does not exist', async () => {
    signIn(user)
    mockApi({
      'GET /projects/nope': () => ({
        status: 404,
        body: { error_code: 'PROJECT_NOT_FOUND', message: 'no' },
      }),
    })
    renderApp('/projects/nope')
    expect(await screen.findByRole('heading', { name: /project not found/i })).toBeInTheDocument()
  })

  it('marks each step from the project\'s real data', async () => {
    signIn(user)
    mockApi(
      finished({
        'GET /variants/v1/estimate': () => ({ body: estimate({ stale: true }) }),
      }),
    )
    renderApp('/projects/p1')

    const steps = await rail()
    expect(await steps.findByRole('button', { name: '7. Estimate, needs attention: Out of date: your choices changed' })).toBeInTheDocument()
    expect(steps.getByRole('button', { name: '2. Upload photos, done' })).toBeInTheDocument()
    expect(steps.getByRole('button', { name: '3. Outline the parts, done' })).toBeInTheDocument()
    expect(steps.getByRole('button', { name: '4. Measure, done' })).toBeInTheDocument()
    expect(steps.getByRole('button', { name: '5. Choose materials, done' })).toBeInTheDocument()
    // nothing is locked once the design has materials
    expect(steps.queryByRole('button', { name: /locked/ })).toBeNull()
    // the open step is marked
    expect(steps.getByRole('button', { name: /1\. Project details/ })).toHaveAttribute('aria-current', 'step')
  })

  it('does not open a step before the one in front of it is complete, and says which', async () => {
    signIn(user)
    mockApi({
      'GET /projects/p1': () => ({ body: project() }),
      'GET /projects/p1/images': () => ({ body: [] }),
      'GET /projects/p1/measurements': () => ({ body: measurements(0, { regions: 0 }) }),
      'GET /projects/p1/variants': () => ({ body: [] }),
      'GET /projects/p1/reports': () => ({ body: [] }),
    })
    renderApp('/projects/p1')

    const steps = await rail()
    const outline = await steps.findByRole('button', { name: '3. Outline the parts, locked: Finish step 2 first' })
    expect(outline).toBeDisabled()
    expect(steps.getByRole('button', { name: '5. Choose materials, locked: Finish step 2 first' })).toBeDisabled()
    expect(steps.getByRole('button', { name: '8. Report, locked: Finish step 2 first' })).toBeDisabled()
    // the step that has to be done next is open
    expect(steps.getByRole('button', { name: /2\. Upload photos/ })).toBeEnabled()

    fireEvent.click(outline)
    expect(screen.getByRole('heading', { name: 'Project details', level: 2 })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Next: Upload photos' }))
    expect(screen.getByRole('heading', { name: 'Upload photos', level: 2 })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next: Outline the parts' })).toBeDisabled()
    expect(screen.getByText(/to go on: add at least one photo/i)).toBeInTheDocument()
  })

  it('sends an address for a locked step back to the step that holds it back', async () => {
    signIn(user)
    mockApi({
      'GET /projects/p1': () => ({ body: project() }),
      'GET /projects/p1/images': () => ({ body: [] }),
      'GET /projects/p1/measurements': () => ({ body: measurements(0, { regions: 0 }) }),
      'GET /projects/p1/variants': () => ({ body: [] }),
      'GET /projects/p1/reports': () => ({ body: [] }),
    })
    renderApp('/projects/p1?step=estimate')
    expect(await screen.findByRole('heading', { name: 'Upload photos', level: 2 })).toBeInTheDocument()
  })

  it('has Back and Next in the same place on every step', async () => {
    signIn(user)
    mockApi(finished({ 'GET /projects/p1/images': () => ({ body: [image()] }) }))
    renderApp('/projects/p1')

    await screen.findByRole('heading', { name: 'Our house', level: 1 })
    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Next: Upload photos' }))
    expect(screen.getByRole('heading', { name: 'Upload photos', level: 2 })).toBeInTheDocument()
    expect(screen.getByText('Step 2 of 8')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next: Outline the parts' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('heading', { name: 'Project details', level: 2 })).toBeInTheDocument()
  })

  it('opens the step named in the address', async () => {
    signIn(user)
    mockApi(finished())
    renderApp('/projects/p1?step=upload')

    expect(await screen.findByRole('heading', { name: 'Upload photos', level: 2 })).toBeInTheDocument()
    expect((await rail()).getByRole('button', { name: /2\. Upload photos/ })).toHaveAttribute('aria-current', 'step')
  })

  it('shows the area (square feet first) and the estimate with its range in the header', async () => {
    signIn(user)
    mockApi(finished())
    renderApp('/projects/p1')

    // 100 m2 = 1,076 sq ft
    expect(await screen.findByText('1,076 sq ft')).toBeInTheDocument()
    expect(screen.getByText('100 m²')).toBeInTheDocument()
    expect(await screen.findByText('₹1,23,456')).toBeInTheDocument()
    expect(screen.getByText(/₹1,10,000 to ₹1,37,000/)).toBeInTheDocument()
  })

  it('says what is not measured or estimated yet', async () => {
    signIn(user)
    mockApi({
      'GET /projects/p1': () => ({ body: project() }),
      'GET /projects/p1/measurements': () => ({ body: measurements(0, { regions: 0 }) }),
      'GET /projects/p1/variants': () => ({ body: [design({ assignment_count: 0 })] }),
      'GET /variants/v1/estimate': () => ({ body: null }),
    })
    renderApp('/projects/p1')

    expect(await screen.findByText('Not measured yet')).toBeInTheDocument()
    expect(await screen.findByText('Not worked out yet')).toBeInTheDocument()
  })

  it('switches the design in use from the header, and keeps it in the address', async () => {
    signIn(user)
    mockApi(
      finished({
        'GET /projects/p1/variants': () => ({
          body: [design(), design({ id: 'v2', name: 'Design 2' })],
        }),
        'GET /variants/v2/estimate': () => ({
          body: estimate({ id: 'e2', variant_id: 'v2', totals: { ...estimateTotals, grand_total: 5000000, low: 4000000, high: 6000000 } }),
        }),
        'GET /variants/v2/renders?light=left': () => ({ body: [] }),
      }),
    )
    renderApp('/projects/p1')

    const switcher = await screen.findByLabelText('Design in use')
    expect(await screen.findByText('₹1,23,456')).toBeInTheDocument()
    fireEvent.change(switcher, { target: { value: 'v2' } })
    expect(await screen.findByText('₹50,000')).toBeInTheDocument()
    expect(screen.getByLabelText('Design in use')).toHaveValue('v2')
  })

  it('has no design switcher until a design exists', async () => {
    signIn(user)
    mockApi({
      'GET /projects/p1': () => ({ body: project() }),
      'GET /projects/p1/variants': () => ({ body: [] }),
    })
    renderApp('/projects/p1')

    await screen.findByRole('heading', { name: 'Our house' })
    expect(screen.queryByLabelText('Design in use')).toBeNull()
  })

  it('keeps cost changes out of the save unless they changed, and sends them when they did', async () => {
    signIn(user)
    const { calls } = mockApi({
      'GET /projects/p1': () => ({ body: project({ version: 2 }) }),
      'PATCH /projects/p1': () => ({ body: project({ version: 3, contingency_pct: 8, tax_pct_material: 12 }) }),
      'GET /projects': () => ({ body: [] }),
    })
    renderApp('/projects/p1')

    fireEvent.change(await screen.findByLabelText('Contingency'), { target: { value: '8' } })
    expect(screen.getByText('Not saved yet')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('GST on materials'), { target: { value: '12' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Saved')
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({
      version: 2,
      name: 'Our house',
      storeys: 1,
      surface_condition: 'painted_good',
      display_units: 'imperial',
      contingency_pct: 8,
      tax_pct_material: 12,
    })
    expect(screen.getByText('All changes saved')).toBeInTheDocument()
  })

  it('asks for a rate per square foot when scaffolding is charged by area, and sends it per m2', async () => {
    signIn(user)
    const { calls } = mockApi({
      'GET /projects/p1': () => ({ body: project({ version: 2 }) }),
      'PATCH /projects/p1': () => ({
        body: project({ version: 3, scaffolding_mode: 'per_m2', scaffolding_rate_minor: 10764 }),
      }),
      'GET /projects': () => ({ body: [] }),
    })
    renderApp('/projects/p1')

    fireEvent.click(await screen.findByRole('radio', { name: 'By area' }))
    fireEvent.change(screen.getByLabelText('Scaffolding rate per square foot'), { target: { value: '10' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Saved')
    const body = calls.find((c) => c.method === 'PATCH')?.body as Record<string, unknown>
    expect(body.scaffolding_mode).toBe('per_m2')
    // Rs 10 per sq ft is Rs 107.64 per m2, kept as paise
    expect(body.scaffolding_rate_minor).toBe(10764)
  })

  it('explains a cost that is not a number instead of saving it', async () => {
    signIn(user)
    const { calls } = mockApi({ 'GET /projects/p1': () => ({ body: project() }) })
    renderApp('/projects/p1')

    fireEvent.change(await screen.findByLabelText('Contingency'), { target: { value: 'lots' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Enter a number from 0 to 50.')).toBeInTheDocument()
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false)
  })

  it('on a phone there is one step bar (not a second set of buttons beside a rail)', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    signIn(user)
    mockApi(finished())
    renderApp('/projects/p1')

    await screen.findByRole('heading', { name: 'Our house', level: 1 })
    expect(screen.getAllByRole('button', { name: /^\d\. / })).toHaveLength(8)
    expect(screen.getByText('Step 1 of 8: Project details')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /5\. Choose materials/ }))
    expect(await screen.findByRole('heading', { name: 'Choose materials', level: 2 })).toBeInTheDocument()
  })

  it('sets the tab title to the step and the project, and moves the focus to the step title', async () => {
    signIn(user)
    mockApi(finished())
    renderApp('/projects/p1')

    await screen.findByRole('heading', { name: 'Our house', level: 1 })
    expect(document.title).toBe('Project details · Our house · Rennovate')
    fireEvent.click(screen.getByRole('button', { name: 'Next: Upload photos' }))
    expect(document.title).toBe('Upload photos · Our house · Rennovate')
    expect(screen.getByRole('heading', { name: 'Upload photos', level: 2 })).toHaveFocus()
  })

  it('is one main area with a skip target and a named step list', async () => {
    signIn(user)
    mockApi(finished())
    renderApp('/projects/p1')

    await screen.findByRole('heading', { name: 'Our house', level: 1 })
    expect(screen.getAllByRole('main')).toHaveLength(1)
    expect(screen.getByRole('navigation', { name: 'Steps' })).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
  })

  it('shows the details form without a save indicator claiming anything on other steps', async () => {
    signIn(user)
    mockApi(finished())
    renderApp('/projects/p1?step=upload')

    await screen.findByRole('heading', { name: 'Upload photos', level: 2 })
    // the upload step does not report saves yet, so the header stays quiet
    expect(screen.queryByText('All changes saved')).toBeNull()
  })
})
