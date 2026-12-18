import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import Konva from 'konva'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { image, mockApi, project, user, type Handler } from '../test/mockApi'
import { renderApp, signIn } from '../test/renderApp'

resetAfterEachTest()

const region = (over: Record<string, unknown> = {}) => ({
  id: 'r1',
  image_id: 'i1',
  plane_id: null,
  label: 'wall',
  geometry_type: 'polygon',
  points: [[100, 100], [500, 100], [500, 400], [100, 400]],
  z_order: 0,
  source: 'user',
  attributes: {},
  ...over,
})

const plane = (over: Record<string, unknown> = {}) => ({
  id: 'pl1',
  image_id: 'i1',
  side: 'front',
  name: 'Front wall',
  corners: [[100, 100], [1100, 100], [1100, 800], [100, 800]],
  calibration: null,
  status: 'uncalibrated',
  scale_x: null,
  scale_y: null,
  oblique: false,
  ...over,
})

const sides = [
  { id: 's1', name: 'front', mode: 'photo', image_count: 1, copy_of_side_id: null, manual_width_m: null, manual_height_m: null, manual_openings_m2: null },
  { id: 's2', name: 'left', mode: 'photo', image_count: 0, copy_of_side_id: null, manual_width_m: null, manual_height_m: null, manual_openings_m2: null },
  { id: 's3', name: 'right', mode: 'photo', image_count: 0, copy_of_side_id: null, manual_width_m: null, manual_height_m: null, manual_openings_m2: null },
  { id: 's4', name: 'rear', mode: 'photo', image_count: 0, copy_of_side_id: null, manual_width_m: null, manual_height_m: null, manual_openings_m2: null },
]

const outlinedWall = {
  id: 'pl1',
  name: 'Front wall',
  status: 'calibrated',
  method: 'A',
  uncertainty_x: 0.03,
  oblique: false,
  regions: [
    { id: 'r1', label: 'wall', measured: true, note: null, gross_m2: 30, openings_m2: 0, net_m2: 30, length_m: null, area_m2: 30, area_low_m2: 29, area_high_m2: 31 },
  ],
}

// A house that is outlined and measured: the later steps only open once the ones before them are complete.
const wallTotals = { count: 1, area_m2: 30, area_low_m2: 29, area_high_m2: 31, length_m: 0 }
const measuredHouse = {
  project_version: 3,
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
          regions: [
            { id: 'r1', label: 'wall', measured: true, note: null, gross_m2: 30, openings_m2: 0, net_m2: 30, length_m: null, area_m2: 30, area_low_m2: 29, area_high_m2: 31 },
          ],
        },
      ],
      totals: { wall: wallTotals },
      warnings: [],
    },
  ],
  totals: { wall: wallTotals },
  warnings: [],
}

function setup(extra: Record<string, Handler> = {}, opts: { regions?: unknown[]; planes?: unknown[]; version?: number } = {}) {
  signIn(user)
  const api = mockApi({
    'GET /projects/p1': () => ({ body: project() }),
    'GET /projects/p1/images': () => ({ body: [image()] }),
    'GET /images/i1/regions': () => ({ body: { project_version: opts.version ?? 1, regions: opts.regions ?? [] } }),
    'GET /images/i1/planes': () => ({ body: { project_version: opts.version ?? 1, planes: opts.planes ?? [] } }),
    'GET /projects/p1/sides': () => ({ body: sides }),
    'GET /projects/p1/measurements': () => ({ body: measuredHouse }),
    ...extra,
  })
  return api
}

async function openStep(name: RegExp) {
  fireEvent.click(await screen.findByRole('button', { name }))
}

function clickPhoto(x: number, y: number) {
  const stage = Konva.stages[Konva.stages.length - 1]
  const p = stage.getAbsoluteTransform().copy().point({ x, y })
  stage.setPointersPositions({ clientX: p.x, clientY: p.y } as unknown as MouseEvent)
  act(() => {
    stage.fire('click', { evt: {}, target: stage })
  })
}

describe('Outline step', () => {
  it('lists the outlines and says when there are none', async () => {
    setup()
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)
    expect(await screen.findByText(/none yet/i)).toBeInTheDocument()
  })

  it('changes what an outline is and saves it with the version it loaded', async () => {
    const { calls } = setup(
      { 'PUT /images/i1/regions': () => ({ body: { project_version: 8, regions: [region({ label: 'door' })] } }) },
      { regions: [region()], version: 7 },
    )
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)

    fireEvent.click(await screen.findByRole('button', { name: 'Wall' }))
    fireEvent.change(screen.getByLabelText('What is it?'), { target: { value: 'door' } })
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Saved')).toBeInTheDocument()
    const put = calls.find((c) => c.method === 'PUT')!
    expect(put.path).toBe('/images/i1/regions')
    const body = put.body as { version: number; regions: { id: string; label: string; attributes: object }[] }
    expect(body.version).toBe(7)
    expect(body.regions).toHaveLength(1)
    expect(body.regions[0]).toMatchObject({ id: 'r1', label: 'door', attributes: { treat_as_opening: true } })
  })

  it('deletes an outline and brings it back with undo', async () => {
    setup({}, { regions: [region()] })
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)

    fireEvent.click(await screen.findByRole('button', { name: 'Wall' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete outline' }))
    expect(await screen.findByText(/none yet/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByRole('button', { name: 'Wall' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Redo' }))
    expect(await screen.findByText(/none yet/i)).toBeInTheDocument()
  })

  it('edits the attributes of a compound wall and a pillar', async () => {
    const { calls } = setup(
      { 'PUT /images/i1/regions': () => ({ body: { project_version: 2, regions: [] } }) },
      {
        regions: [
          region({ id: 'c', label: 'compound_wall', attributes: { both_sides: true } }),
          region({ id: 'p', label: 'pillar', attributes: { shape: 'square', exposed_faces: 4 } }),
        ],
      },
    )
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)

    fireEvent.click(await screen.findByRole('button', { name: 'Compound wall' }))
    fireEvent.click(screen.getByLabelText('Count both sides'))
    fireEvent.click(screen.getByRole('button', { name: 'Pillar' }))
    fireEvent.change(screen.getByLabelText('Faces you can paint'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true))
    const regions = (calls.find((c) => c.method === 'PUT')!.body as { regions: { id: string; attributes: object }[] }).regions
    expect(regions.find((r) => r.id === 'c')!.attributes).toEqual({ both_sides: false })
    expect(regions.find((r) => r.id === 'p')!.attributes).toEqual({ shape: 'square', exposed_faces: 2 })
  })

  it('shows lengths in feet for an imperial project and stores metres', async () => {
    const { calls } = setup(
      { 'PUT /images/i1/regions': () => ({ body: { project_version: 2, regions: [] } }) },
      { regions: [region({ id: 'r', label: 'railing', geometry_type: 'polyline', points: [[10, 10], [200, 10]], attributes: { height_m: 1.0 } })] },
    )
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)

    fireEvent.click(await screen.findByRole('button', { name: 'Railing' }))
    const field = screen.getByLabelText(/railing height \(ft\)/i)
    expect(field).toHaveValue(3.28)
    fireEvent.change(field, { target: { value: '4' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true))
    const saved = (calls.find((c) => c.method === 'PUT')!.body as { regions: { attributes: { height_m: number } }[] }).regions[0]
    expect(saved.attributes.height_m).toBeCloseTo(1.219, 2)
  })

  it('draws a new outline by clicking around it', async () => {
    const { calls } = setup({ 'PUT /images/i1/regions': () => ({ body: { project_version: 2, regions: [] } }) })
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)

    fireEvent.change(await screen.findByLabelText('Part to outline'), { target: { value: 'window' } })
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }))
    expect(screen.getByRole('button', { name: 'Finish outline' })).toBeDisabled()

    clickPhoto(300, 200)
    clickPhoto(500, 200)
    clickPhoto(500, 400)
    clickPhoto(300, 400)
    fireEvent.click(await screen.findByRole('button', { name: 'Finish outline' }))

    expect(await screen.findByRole('button', { name: 'Window' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true))
    const saved = (calls.find((c) => c.method === 'PUT')!.body as { regions: { label: string; points: number[][] }[] }).regions[0]
    expect(saved.label).toBe('window')
    expect(saved.points).toHaveLength(4)
    expect(saved.points[0][0]).toBeCloseTo(300, 0)
    expect(saved.points[0][1]).toBeCloseTo(200, 0)
  })

  it('cancels a drawing with Escape', async () => {
    setup()
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)
    fireEvent.click(await screen.findByRole('button', { name: 'Draw' }))
    clickPhoto(300, 200)
    fireEvent.keyDown(screen.getByRole('toolbar', { name: 'Tools' }), { key: 'Escape' })
    expect(await screen.findByRole('button', { name: 'Draw' })).toBeInTheDocument()
    expect(screen.getByText(/none yet/i)).toBeInTheDocument()
  })

  it('says so when the project changed in another window, and reloads', async () => {
    let loads = 0
    const { calls } = setup(
      {
        'GET /images/i1/regions': () => {
          loads += 1
          return { body: { project_version: loads === 1 ? 1 : 5, regions: [region()] } }
        },
        'PUT /images/i1/regions': () => ({ status: 409, body: { error_code: 'VERSION_CONFLICT', message: 'x' } }),
      },
    )
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)
    fireEvent.click(await screen.findByRole('button', { name: 'Wall' }))
    fireEvent.change(screen.getByLabelText('What is it?'), { target: { value: 'custom_zone' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('This project changed in another window.')).toBeInTheDocument()
    await waitFor(() => expect(loads).toBe(2))
    expect(calls.filter((c) => c.path === '/images/i1/regions' && c.method === 'GET')).toHaveLength(2)
  })

  it('does not open before there is a photo, and says why', async () => {
    signIn(user)
    mockApi({
      'GET /projects/p1': () => ({ body: project() }),
      'GET /projects/p1/images': () => ({ body: [] }),
      'GET /projects/p1/measurements': () => ({ body: { project_version: 1, sides: [], totals: {}, warnings: [] } }),
    })
    renderApp('/projects/p1?step=regions')
    // the address asked for step 3: it sends you to the step that is holding it back
    expect(await screen.findByRole('heading', { name: /what makes a good photo/i })).toBeInTheDocument()
    const outline = screen.getByRole('button', { name: /3\. Outline the parts/ })
    expect(outline).toBeDisabled()
    expect(screen.getByRole('button', { name: /Next: Outline the parts/ })).toBeDisabled()
    expect(screen.getByText(/to go on: add at least one photo/i)).toBeInTheDocument()
  })

  it('has a toolbar with every tool, and says whether the work is saved', async () => {
    setup({}, { regions: [region()] })
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)

    const toolbar = await screen.findByRole('toolbar', { name: 'Tools' })
    for (const name of ['Select and edit', 'Move the photo', 'Draw', 'Outline with help', 'Undo', 'Redo', 'Fit to screen', 'Save']) {
      expect(within(toolbar).getByRole('button', { name })).toBeInTheDocument()
    }
    expect(within(toolbar).getByRole('button', { name: 'Select and edit' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(toolbar).getByRole('button', { name: 'Undo' })).toBeDisabled()
    expect(within(toolbar).getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(within(toolbar).getByText('Saved')).toBeInTheDocument()
    expect(await screen.findByText('All changes saved')).toBeInTheDocument() // the header, via useReportSaveState

    fireEvent.click(within(toolbar).getByRole('button', { name: 'Move the photo' }))
    expect(within(toolbar).getByRole('button', { name: 'Move the photo' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(toolbar).getByRole('button', { name: 'Select and edit' })).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(screen.getByRole('button', { name: 'Wall' }))
    fireEvent.change(screen.getByLabelText('What is it?'), { target: { value: 'door' } })
    expect(within(toolbar).getByText('Unsaved changes')).toBeInTheDocument()
    expect(screen.getByText('Not saved yet')).toBeInTheDocument() // the header
    expect(within(toolbar).getByRole('button', { name: 'Save' })).toBeEnabled()
  })

  it('moves between the tools with the arrow keys', async () => {
    setup()
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)
    const select = within(await screen.findByRole('toolbar', { name: 'Tools' })).getByRole('button', { name: 'Select and edit' })
    select.focus()
    fireEvent.keyDown(select, { key: 'ArrowRight' })
    expect(screen.getByRole('button', { name: 'Move the photo' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('button', { name: 'Move the photo' }), { key: 'ArrowLeft' })
    expect(select).toHaveFocus()
  })

  it('undoes and redoes with the keyboard', async () => {
    setup({}, { regions: [region()] })
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)
    fireEvent.click(await screen.findByRole('button', { name: 'Wall' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete outline' }))
    expect(await screen.findByText(/none yet/i)).toBeInTheDocument()

    const toolbar = screen.getByRole('toolbar', { name: 'Tools' })
    fireEvent.keyDown(toolbar, { key: 'z', ctrlKey: true })
    expect(await screen.findByRole('button', { name: 'Wall' })).toBeInTheDocument()
    fireEvent.keyDown(toolbar, { key: 'z', ctrlKey: true, shiftKey: true })
    expect(await screen.findByText(/none yet/i)).toBeInTheDocument()
  })

  it('groups the outlines by part, with counts, and hides a kind of part from the photo', async () => {
    setup(
      {},
      {
        regions: [
          region({ id: 'a', label: 'wall' }),
          region({ id: 'b', label: 'window', z_order: 1 }),
          region({ id: 'c', label: 'window', z_order: 2 }),
        ],
      },
    )
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)

    const list = await screen.findByRole('region', { name: 'Outlines' })
    expect(within(list).getAllByRole('button', { name: 'Window' })).toHaveLength(2)
    expect(within(list).getByRole('button', { name: 'Wall' })).toBeInTheDocument()

    const lines = () => Konva.stages[Konva.stages.length - 1].find('Line').length
    await waitFor(() => expect(lines()).toBe(3))
    const toggle = within(list).getByRole('checkbox', { name: 'Show Window' })
    expect(toggle).toBeChecked()
    fireEvent.click(toggle)
    expect(toggle).not.toBeChecked()
    await waitFor(() => expect(lines()).toBe(1)) // only the wall is left on the photo
    expect(within(list).getAllByText('Hidden')).toHaveLength(2)
  })

  it('shows the photo switcher only when there are several photos, and loads the one picked', async () => {
    const { calls } = setup({
      'GET /projects/p1/images': () => ({ body: [image(), image({ id: 'i2', filename: 'side.jpg', side: 'left' })] }),
      'GET /images/i2/regions': () => ({ body: { project_version: 1, regions: [region({ id: 'r9', label: 'door', image_id: 'i2' })] } }),
      'GET /images/i2/planes': () => ({ body: { project_version: 1, planes: [] } }),
    })
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)

    const group = await screen.findByRole('group', { name: 'Choose the photo' })
    expect(within(group).getByRole('button', { name: 'Photo 1, Front' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(within(group).getByRole('button', { name: 'Photo 2, Left side' }))

    expect(await screen.findByRole('button', { name: 'Door' })).toBeInTheDocument()
    expect(calls.some((c) => c.path === '/images/i2/regions')).toBe(true)
    expect(screen.getByRole('button', { name: 'Photo 2, Left side' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('warns before the page is closed with changes that are not saved', async () => {
    setup({}, { regions: [region()] })
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)
    fireEvent.click(await screen.findByRole('button', { name: 'Wall' }))

    const clean = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(clean)
    expect(clean.defaultPrevented).toBe(false)

    fireEvent.change(screen.getByLabelText('What is it?'), { target: { value: 'door' } })
    const dirty = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(dirty)
    expect(dirty.defaultPrevented).toBe(true)
  })

  it('says so when saving fails, and keeps the work', async () => {
    setup(
      { 'PUT /images/i1/regions': () => ({ status: 500, body: { error_code: 'INTERNAL_ERROR', message: 'x' } }) },
      { regions: [region()] },
    )
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)
    fireEvent.click(await screen.findByRole('button', { name: 'Wall' }))
    fireEvent.change(screen.getByLabelText('What is it?'), { target: { value: 'door' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    // the toolbar and the header
    await waitFor(() => expect(screen.getAllByText("Couldn't save")).toHaveLength(2))
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
    fireEvent.change(screen.getByLabelText('What is it?'), { target: { value: 'window' } })
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
  })
})

describe('Measure step', () => {
  it('adds a wall, takes its size in feet and saves it', async () => {
    const { calls } = setup({
      'PUT /images/i1/planes': () => ({ body: { project_version: 2, planes: [plane({ status: 'calibrated', scale_x: 0.008 })] } }),
      'PUT /images/i1/regions': () => ({ body: { project_version: 3, regions: [] } }),
    })
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)

    fireEvent.click(await screen.findByRole('button', { name: 'Add a wall' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Scale' }))
    fireEvent.click(await screen.findByLabelText(/I know the wall.s width and height/))
    fireEvent.change(screen.getByLabelText('Width (ft)'), { target: { value: '26.25' } })
    fireEvent.change(screen.getByLabelText('Height (ft)'), { target: { value: '19.69' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true))
    const put = calls.find((c) => c.method === 'PUT' && c.path === '/images/i1/planes')!
    const body = put.body as { version: number; planes: { name: string; side: string; corners: number[][]; calibration: { method: string; width_m: number; height_m: number } }[] }
    expect(body.version).toBe(1)
    expect(body.planes[0].name).toBe('Wall 1')
    expect(body.planes[0].side).toBe('front')
    expect(body.planes[0].corners).toHaveLength(4)
    expect(body.planes[0].calibration.method).toBe('A')
    expect(body.planes[0].calibration.width_m).toBeCloseTo(8.0, 1)
    expect(body.planes[0].calibration.height_m).toBeCloseTo(6.0, 1)
  })

  it('will not save a scale that is half filled in', async () => {
    const { calls } = setup({}, { planes: [plane({ calibration: { method: 'A', references: [] } })] })
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Front' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    // the message is shown where it is fixed: the Scale tab opens by itself
    expect(await screen.findByRole('alert')).toHaveTextContent(/real width and height/)
    expect(screen.getByRole('tab', { name: 'Scale' })).toHaveAttribute('aria-selected', 'true')
    expect(calls.some((c) => c.method === 'PUT')).toBe(false)

    // and goes away with the next edit
    fireEvent.change(screen.getByLabelText('Width (ft)'), { target: { value: '20' } })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows what is on each wall, and goes to the scale from the walls tab', async () => {
    setup({}, { planes: [plane(), plane({ id: 'pl2', name: 'Side wall', side: 'left', calibration: { method: 'A', width_m: 5, height_m: 3, references: [] } })] })
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)

    const walls = await screen.findByRole('list', { name: 'Walls in this photo' })
    expect(within(walls).getByRole('button', { name: /Front wall/ })).toHaveAttribute('aria-pressed', 'true')
    expect(within(walls).getByText('No scale yet')).toBeInTheDocument()
    expect(within(walls).getByText('Scale set')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Selected wall' })).toBeInTheDocument()

    fireEvent.click(within(walls).getByRole('button', { name: /Side wall/ }))
    expect(screen.queryByText('Next, say how big this wall is')).toBeNull()
    fireEvent.click(within(walls).getByRole('button', { name: /Front wall/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Go to Scale' }))
    expect(screen.getByRole('tab', { name: 'Scale', selected: true })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Scale of this wall' })).toBeInTheDocument()
  })

  it('renames a wall and deletes it, and undo brings it back', async () => {
    setup({}, { planes: [plane()] })
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)

    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Main wall' } })
    expect(screen.getByRole('button', { name: /Main wall/ })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Which side?'), { target: { value: 'left' } })
    expect(within(screen.getByRole('list', { name: 'Walls in this photo' })).getByText('Left side')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Delete this wall' }))
    expect(await screen.findByText('No walls yet')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByRole('button', { name: /Main wall/ })).toBeInTheDocument()
  })

  it('asks for a wall first on the scale tab when there is none', async () => {
    setup()
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)
    fireEvent.click(await screen.findByRole('tab', { name: 'Scale' }))
    expect(screen.getByText('Add a wall first')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Go to Walls' }))
    expect(screen.getByRole('button', { name: 'Add a wall' })).toBeInTheDocument()
  })

  it('marks a known length on the photo and asks for its real length', async () => {
    setup({}, { planes: [plane({ calibration: { method: 'B-measured', references: [] } })] })
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)

    fireEvent.click(await screen.findByRole('tab', { name: 'Scale' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Mark a length across' }))
    expect(screen.getByText(/click two points/i)).toBeInTheDocument()
    clickPhoto(200, 700)
    clickPhoto(300, 700)

    const field = await screen.findByLabelText(/real length of the across line/i)
    fireEvent.change(field, { target: { value: '3' } })
    expect(field).toHaveValue(3)
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
  })

  it('uses a door outline as the ruler, with a standard 3 ft by 7 ft door', async () => {
    setup(
      {},
      {
        planes: [plane({ calibration: { method: 'B-default', references: [] } })],
        regions: [region({ id: 'd', label: 'door', plane_id: 'pl1', points: [[200, 500], [260, 500], [260, 700], [200, 700]] })],
      },
    )
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)

    fireEvent.click(await screen.findByRole('tab', { name: 'Scale' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Use my door outline as the ruler' }))
    const across = await screen.findByLabelText(/real length of the across line/i)
    const up = screen.getByLabelText(/real length of the upward line/i)
    expect(Number(across.getAttribute('value'))).toBeCloseTo(2.99, 1)
    expect(Number(up.getAttribute('value'))).toBeCloseTo(6.99, 1)
  })

  it('says honestly that a standard door is only as good as the door is standard', async () => {
    setup({}, { planes: [plane({ calibration: { method: 'B-default', references: [] } })] })
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)
    fireEvent.click(await screen.findByRole('tab', { name: 'Scale' }))

    const note = await screen.findByText(/the result is only as good as the door is standard/i)
    expect(note).toBeInTheDocument()
    const text = note.parentElement!.textContent ?? ''
    expect(text).toMatch(/3 ft × 7 ft/)
    expect(text).toMatch(/30%/)
    expect(text).toMatch(/not for a wrongly typed length/)
    expect(text).toMatch(/15% too low gave an area about 13% too small/)
  })

  it('does not show the door note for the other ways of giving the scale', async () => {
    setup({}, { planes: [plane({ calibration: { method: 'A', width_m: 5, height_m: 3, references: [] } })] })
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)
    fireEvent.click(await screen.findByRole('tab', { name: 'Scale' }))
    await screen.findByLabelText('Width (ft)')
    expect(screen.queryByText(/only as good as the door is standard/i)).toBeNull()
  })

  it('refuses a single length on a wall seen from a steep angle', async () => {
    setup({}, { planes: [plane({ oblique: true })] })
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)
    fireEvent.click(await screen.findByRole('tab', { name: 'Scale' }))
    expect(await screen.findByText(/this wall is seen from a steep angle/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/I know just one length/)).toBeDisabled()
  })

  it('says the scale is saved once it is', async () => {
    setup({}, { planes: [plane({ status: 'calibrated', scale_x: 0.008, calibration: { method: 'A', width_m: 8, height_m: 6, references: [] } })] })
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)
    fireEvent.click(await screen.findByRole('tab', { name: 'Scale' }))
    expect(await screen.findByText('Scale saved. Outlines on this wall are now measured.')).toBeInTheDocument()
  })

  it('shows the measurements in square feet first, with the uncertainty', async () => {
    setup({
      'GET /projects/p1/measurements': () => ({
        body: {
          project_version: 3,
          totals: {
            wall: { count: 1, area_m2: 100, area_low_m2: 94, area_high_m2: 106, length_m: 0 },
            railing: { count: 1, area_m2: 6, area_low_m2: 5.6, area_high_m2: 6.4, length_m: 10 },
          },
          sides: [
            { id: 's1', name: 'front', mode: 'photo', copy_of: null, planes: [outlinedWall], warnings: [], totals: {} },
            { id: 's4', name: 'rear', mode: 'excluded', copy_of: null, planes: [], totals: {}, warnings: [{ code: 'SIDE_EXCLUDED' }] },
          ],
          warnings: [],
        },
      }),
    })
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)
    fireEvent.click(await screen.findByRole('tab', { name: 'Results' }))

    const panel = await screen.findByRole('region', { name: 'Measurements' })
    expect(await within(panel).findByText(/1,076 sq ft/)).toBeInTheDocument()
    expect(within(panel).getByText('100 m²')).toBeInTheDocument()
    expect(within(panel).getByText('±6%')).toBeInTheDocument()
    expect(within(panel).getByText(/32.8 ft \(10 m\)/)).toBeInTheDocument()
    expect(within(panel).getByText(/left out of the estimate on purpose/i)).toBeInTheDocument()
  })

  it('shows walls, windows, doors and the other parts as separate figures', async () => {
    setup({
      'GET /projects/p1/measurements': () => ({
        body: {
          project_version: 3,
          totals: {
            wall: { count: 2, area_m2: 100, area_low_m2: 94, area_high_m2: 106, length_m: 0 },
            window: { count: 4, area_m2: 8, area_low_m2: 7, area_high_m2: 9, length_m: 0 },
            railing: { count: 1, area_m2: 6, area_low_m2: 5.6, area_high_m2: 6.4, length_m: 10 },
            pillar: { count: 2, area_m2: 3, area_low_m2: 2.8, area_high_m2: 3.2, length_m: 0 },
          },
          sides: [{ id: 's1', name: 'front', mode: 'photo', copy_of: null, planes: [outlinedWall], warnings: [], totals: {} }],
          warnings: [],
        },
      }),
    })
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)
    fireEvent.click(await screen.findByRole('tab', { name: 'Results' }))

    const panel = await screen.findByRole('region', { name: 'Whole house' })
    expect(await within(panel).findByText('Walls (2)')).toBeInTheDocument()
    expect(within(panel).getByText('Windows (4)')).toBeInTheDocument()
    expect(within(panel).getByText('Doors')).toBeInTheDocument()
    expect(within(panel).getByText('None')).toBeInTheDocument() // no door outlined
    expect(within(panel).getByText('Other parts')).toBeInTheDocument()
    expect(within(panel).getByText('3')).toBeInTheDocument() // a railing and two pillars
    const table = within(panel).getByRole('table', { name: 'Other parts of the house' })
    expect(within(table).getByText('Railing')).toBeInTheDocument()
    expect(within(table).getByText('Pillar')).toBeInTheDocument()
  })

  it('puts every warning in one notice on top, with the side it is about', async () => {
    setup({
      'GET /projects/p1/measurements': () => ({
        body: {
          project_version: 3,
          totals: { wall: { count: 1, area_m2: 100, area_low_m2: 94, area_high_m2: 106, length_m: 0 } },
          sides: [
            {
              id: 's1', name: 'front', mode: 'photo', copy_of: null, planes: [outlinedWall], totals: {},
              warnings: [{ code: 'PLANE_NOT_CALIBRATED' }, { code: 'WALL_TOO_TALL_FOR_STOREYS' }],
            },
            { id: 's2', name: 'left', mode: 'photo', copy_of: null, planes: [], totals: {}, warnings: [{ code: 'SIDE_HAS_NO_MEASUREMENT', side: 'left' }] },
          ],
          // the totals repeat what the sides said, and add what belongs to no side
          warnings: [
            { code: 'PLANE_NOT_CALIBRATED' },
            { code: 'WALL_TOO_TALL_FOR_STOREYS' },
            { code: 'SIDE_HAS_NO_MEASUREMENT', side: 'left' },
            { code: 'REGION_NOT_ON_A_WALL' },
          ],
        },
      }),
    })
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)
    fireEvent.click(await screen.findByRole('tab', { name: 'Results' }))

    const panel = await screen.findByRole('region', { name: 'Measurements' })
    expect(await within(panel).findByText('4 things to check')).toBeInTheDocument()
    expect(within(panel).getAllByText(/a wall has no scale yet/i)).toHaveLength(1)
    expect(within(panel).getAllByText(/taller than the number of storeys/i)).toHaveLength(1)
    expect(within(panel).getByText(/no measured wall yet for this side/i)).toBeInTheDocument()
    expect(within(panel).getByText(/an outline is not on any wall/i)).toBeInTheDocument()
    expect(within(panel).getAllByText('Left side:')).toHaveLength(1)
    expect(within(panel).getAllByText('Needs a look')).toHaveLength(2) // the two sides that have something to check
  })

  it('shows no warning notice when there is nothing to check', async () => {
    setup()
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)
    fireEvent.click(await screen.findByRole('tab', { name: 'Results' }))
    const panel = await screen.findByRole('region', { name: 'Measurements' })
    expect(within(panel).queryByText(/things? to check/i)).toBeNull()
  })

  it('says the figures are from the last save while there are unsaved changes', async () => {
    setup({}, { planes: [plane()] })
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Front' } })
    fireEvent.click(screen.getByRole('tab', { name: 'Results' }))
    expect(await screen.findByText('These figures are from your last save. Save to update them.')).toBeInTheDocument()
  })

  it('changes what happens to a side and keeps the version in step', async () => {
    const { calls } = setup({
      'PATCH /projects/p1/sides/s4': () => ({ body: { ...sides[3], mode: 'excluded', project_version: 6 } }),
    }, { version: 5 })
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)
    fireEvent.click(await screen.findByRole('tab', { name: 'Sides' }))

    fireEvent.change(await screen.findByLabelText(/what to do with the back/i), { target: { value: 'excluded' } })
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true))
    expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({ version: 5, mode: 'excluded' })
  })

  it('offers the other sides to copy, and defaults to one of them', async () => {
    const { calls } = setup({
      'PATCH /projects/p1/sides/s2': () => ({ body: { ...sides[1], mode: 'copy', copy_of_side_id: 's1', project_version: 2 } }),
    })
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)
    fireEvent.click(await screen.findByRole('tab', { name: 'Sides' }))

    fireEvent.change(await screen.findByLabelText(/what to do with the left side/i), { target: { value: 'copy' } })
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true))
    expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({ version: 1, mode: 'copy', copy_of_side_id: 's1' })
  })

  it('has the four tabs, and moves between them with the arrow keys', async () => {
    setup()
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)

    const tabs = await screen.findByRole('tablist', { name: 'Measuring' })
    expect(within(tabs).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Walls', 'Scale', 'Sides', 'Results'])
    expect(within(tabs).getByRole('tab', { name: 'Walls' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(within(tabs).getByRole('tab', { name: 'Walls' }), { key: 'ArrowRight' })
    expect(within(tabs).getByRole('tab', { name: 'Scale' })).toHaveAttribute('aria-selected', 'true')
  })

  it('shows the toolbar without the drawing tools', async () => {
    setup()
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)
    const toolbar = await screen.findByRole('toolbar', { name: 'Tools' })
    expect(within(toolbar).queryByRole('button', { name: 'Draw' })).toBeNull()
    expect(within(toolbar).queryByRole('button', { name: 'Outline with help' })).toBeNull()
    expect(within(toolbar).getByRole('button', { name: 'Fit to screen' })).toBeInTheDocument()
  })
})

describe('Outline with help', () => {
  const status = (available: boolean) => ({
    'GET /segmentation/status': () => ({ body: { configured: available, available } }),
  })
  const suggestion = {
    polygon: [[300, 300], [500, 300], [500, 450], [300, 450]],
    extra_polygons: [],
    score: 0.93,
    area_frac: 0.05,
  }
  const open = async () => {
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)
    return screen.findByRole('button', { name: 'Outline with help' })
  }

  it('is switched off, with a reason, when the segmentation service is not there', async () => {
    setup()
    const button = await open()
    expect(button).toBeDisabled()
    expect(screen.getByText(/not available right now. Draw the parts by hand/)).toBeInTheDocument()
  })

  it('suggests an outline for a click and keeps it only when accepted', async () => {
    const { calls } = setup({
      ...status(true),
      'POST /images/i1/segment-point': () => ({ body: suggestion }),
      'PUT /images/i1/regions': () => ({ body: { project_version: 2, regions: [region({ id: 'n1', source: 'ai' })] } }),
    })
    await waitFor(() => expect(true).toBe(true))
    const button = await open()
    await waitFor(() => expect(button).toBeEnabled())
    fireEvent.click(button)
    expect(screen.getByRole('region', { name: 'Outline with help' })).toBeInTheDocument()

    clickPhoto(400, 380)
    expect(await screen.findByText(/Here is a suggested outline/)).toBeInTheDocument()
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      points: [{ x: expect.any(Number), y: expect.any(Number), label: 1 }],
      box: null,
    })
    expect(screen.getByText('Saved')).toBeInTheDocument() // nothing was added yet

    fireEvent.click(screen.getByRole('button', { name: 'Use this outline' }))
    expect(await screen.findByText('Unsaved changes')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true))
    const sent = (calls.find((c) => c.method === 'PUT')!.body as { regions: { source: string; label: string }[] }).regions
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ source: 'ai', label: 'wall' })
  })

  it('sends a box drawn with two clicks, whichever corner comes first', async () => {
    const { calls } = setup({ ...status(true), 'POST /images/i1/segment-point': () => ({ body: suggestion }) })
    const button = await open()
    await waitFor(() => expect(button).toBeEnabled())
    fireEvent.click(button)
    fireEvent.click(screen.getByLabelText('Draw a box around it'))

    clickPhoto(500, 450)
    expect(screen.getByText(/click the opposite corner/i)).toBeInTheDocument()
    clickPhoto(300, 300)
    await screen.findByText(/Here is a suggested outline/)
    const body = calls.find((c) => c.method === 'POST')!.body as { box: number[]; points: unknown[] }
    expect(body.points).toEqual([])
    expect(body.box[0]).toBeCloseTo(300, 0)
    expect(body.box[1]).toBeCloseTo(300, 0)
    expect(body.box[2]).toBeCloseTo(500, 0)
    expect(body.box[3]).toBeCloseTo(450, 0)
  })

  it('lets a later click mark what to leave out', async () => {
    const { calls } = setup({ ...status(true), 'POST /images/i1/segment-point': () => ({ body: suggestion }) })
    const button = await open()
    await waitFor(() => expect(button).toBeEnabled())
    fireEvent.click(button)
    const leave = screen.getByLabelText(/next click marks what to leave out/i)
    expect(leave).toBeDisabled() // nothing to leave out of yet

    clickPhoto(400, 380)
    await screen.findByText(/Here is a suggested outline/)
    await waitFor(() => expect(leave).toBeEnabled())
    fireEvent.click(leave)
    clickPhoto(450, 420)
    await waitFor(() => expect(calls.filter((c) => c.method === 'POST')).toHaveLength(2))
    const second = calls.filter((c) => c.method === 'POST')[1].body as { points: { label: number }[] }
    expect(second.points.map((p) => p.label)).toEqual([1, 0])
  })

  it('says so when the service goes down in the middle, and starts again cleanly', async () => {
    setup({
      ...status(true),
      'POST /images/i1/segment-point': () => ({
        status: 503,
        body: { error_code: 'DETECTION_UNAVAILABLE', message: 'down' },
      }),
    })
    const button = await open()
    await waitFor(() => expect(button).toBeEnabled())
    fireEvent.click(button)
    clickPhoto(400, 380)
    expect(await screen.findByText('Automatic outlining is unavailable.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Use this outline' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Start again' }))
    expect(screen.getByText(/Click on the wall/)).toBeInTheDocument()
  })

  it('is not offered for railings and roof edges, which are drawn by hand', async () => {
    setup(status(true))
    const button = await open()
    await waitFor(() => expect(button).toBeEnabled())
    fireEvent.change(screen.getByLabelText('Part to outline'), { target: { value: 'railing' } })
    expect(screen.getByRole('button', { name: 'Outline with help' })).toBeDisabled()
    expect(screen.getByText(/Railings and roof edges are drawn by hand/)).toBeInTheDocument()
  })
})
