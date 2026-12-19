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

/** A part button of step 3 ("Wall", "Window", "Door"). */
const part = (name: string) =>
  within(screen.getByRole('group', { name: 'What do you want to outline?' })).getByRole('button', { name })
/** A button of the second row (balcony, pillar, gate, railing, roof edge, parapet). */
const secondPart = (name: string) =>
  within(screen.getByRole('group', { name: 'Other parts of the house' })).getByRole('button', { name })
/** A button of the "More parts" group. */
const morePart = (name: string) =>
  within(screen.getByRole('group', { name: 'More parts to outline' })).getByRole('button', { name })
/** The list of outlines (it is folded away until opened, which the tests do not need). */
const outlines = () => within(screen.getByRole('region', { name: 'Outlines' }))
async function pickOutline(name: string, nth = 0) {
  const list = within(await screen.findByRole('region', { name: 'Outlines' }))
  fireEvent.click(list.getAllByRole('button', { name })[nth])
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
  it('says there are no outlines yet and shows what to do, line by line', async () => {
    setup()
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)
    expect(await screen.findByText(/no outlines yet/i)).toBeInTheDocument()

    const todo = screen.getByRole('region', { name: 'What to do' })
    expect(within(todo).getByText('1. Trace the whole wall (needed)')).toBeInTheDocument()
    expect(within(todo).getByText('2. Trace each window and door (optional, they are taken off the wall)')).toBeInTheDocument()
    expect(within(todo).getByText('3. Press Save, then Next')).toBeInTheDocument()
    expect(within(todo).getAllByText(/^Still to do:$/)).toHaveLength(3)
    expect(within(todo).getByText('Walls 0, Windows 0, Doors 0')).toBeInTheDocument()
    expect(within(todo).queryByText(/ready to go on/)).toBeNull()
  })

  it('has three big part buttons, a row for the other parts of the house, and the rare ones folded away in "More parts"', async () => {
    setup()
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)
    await screen.findByText(/no outlines yet/i)

    const main = screen.getByRole('group', { name: 'What do you want to outline?' })
    expect(within(main).getAllByRole('button').map((b) => b.textContent)).toEqual(['Wall', 'Window', 'Door'])
    expect(screen.queryByLabelText('Part to outline')).toBeNull() // the old dropdown is gone

    const second = screen.getByRole('group', { name: 'Other parts of the house' })
    expect(second.closest('details')).toBeNull() // visible, not folded away
    expect(within(second).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Balcony',
      'Pillar or column',
      'Gate',
      'Railing',
      'Roof edge',
      'Parapet',
    ])

    const more = screen.getByRole('group', { name: 'More parts to outline' })
    expect(more.closest('details')).not.toHaveAttribute('open')
    expect(within(more).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Part of a wall',
      'Compound wall',
      'Tree, car or pole in front',
    ])
  })

  it('starts drawing as soon as a part is chosen, with no separate Draw button', async () => {
    setup()
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)
    await screen.findByText(/no outlines yet/i)
    expect(screen.queryByRole('region', { name: 'Drawing an outline' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Draw' })).toBeNull()

    fireEvent.click(part('Window'))
    const drawing = screen.getByRole('region', { name: 'Drawing an outline' })
    expect(within(drawing).getByText('Drawing: window')).toBeInTheDocument()
    expect(part('Window')).toHaveAttribute('aria-pressed', 'true')
    expect(part('Wall')).toHaveAttribute('aria-pressed', 'false')
    expect(Konva.stages[Konva.stages.length - 1].container().style.cursor).toBe('crosshair')

    fireEvent.click(part('Door'))
    expect(screen.getByText('Drawing: door')).toBeInTheDocument()
    expect(part('Door')).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(secondPart('Railing'))
    expect(screen.getByText('Drawing: railing')).toBeInTheDocument()
    expect(secondPart('Railing')).toHaveAttribute('aria-pressed', 'true')
    expect(part('Door')).toHaveAttribute('aria-pressed', 'false')
  })

  it('arms a part from the second row and from More parts, and the options of every kind are under More options', async () => {
    setup()
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)
    await screen.findByText(/no outlines yet/i)
    fireEvent.click(secondPart('Pillar or column'))
    expect(screen.getByText('Drawing: pillar')).toBeInTheDocument()
    fireEvent.click(secondPart('Gate'))
    expect(screen.getByText('Drawing: gate')).toBeInTheDocument()
    fireEvent.click(morePart('Compound wall'))
    expect(screen.getByText('Drawing: compound wall')).toBeInTheDocument()
    expect(morePart('Compound wall')).toHaveAttribute('aria-pressed', 'true')
    expect(secondPart('Gate')).toHaveAttribute('aria-pressed', 'false')
  })

  it('shows the options of a gate, a balcony, a parapet and a roof edge for the selected outline', async () => {
    setup(
      {},
      {
        regions: [
          region({ id: 'g', label: 'gate', attributes: { treat_as_opening: true } }),
          region({ id: 'b', label: 'balcony', attributes: { soffit_depth_m: 0 } }),
          region({ id: 'pa', label: 'parapet', attributes: { both_sides: false } }),
          region({ id: 're', label: 'roof_edge', geometry_type: 'polyline', points: [[10, 10], [200, 10]], attributes: { fascia_height_m: 0.3 } }),
        ],
      },
    )
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)
    await pickOutline('Gate')
    expect(await screen.findByLabelText('Cut it out of the wall area')).toBeInTheDocument()
    await pickOutline('Balcony')
    expect(await screen.findByLabelText(/Depth of the underside/)).toBeInTheDocument()
    await pickOutline('Parapet')
    expect(await screen.findByLabelText('Count both sides')).toBeInTheDocument()
    await pickOutline('Roof edge')
    expect(await screen.findByLabelText(/Height of the edge board/)).toBeInTheDocument()
  })

  it('draws a new outline by clicking around it, and goes back to selecting when it is finished', async () => {
    const { calls } = setup({ 'PUT /images/i1/regions': () => ({ body: { project_version: 2, regions: [] } }) })
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)

    fireEvent.click(await screen.findByRole('button', { name: 'Window' }))
    expect(screen.getByRole('button', { name: 'Finish outline' })).toBeDisabled()

    clickPhoto(300, 200)
    clickPhoto(500, 200)
    clickPhoto(500, 400)
    clickPhoto(300, 400)
    fireEvent.click(await screen.findByRole('button', { name: 'Finish outline' }))

    // done: the drawing tool is off, the new outline is selected for changing
    expect(screen.queryByRole('region', { name: 'Drawing an outline' })).toBeNull()
    expect(part('Window')).toHaveAttribute('aria-pressed', 'false')
    expect(await screen.findByLabelText('What is it?')).toHaveValue('window')

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true))
    const saved = (calls.find((c) => c.method === 'PUT')!.body as { regions: { label: string; points: number[][] }[] }).regions[0]
    expect(saved.label).toBe('window')
    expect(saved.points).toHaveLength(4)
    expect(saved.points[0][0]).toBeCloseTo(300, 0)
    expect(saved.points[0][1]).toBeCloseTo(200, 0)
  })

  it('ticks the checklist as the wall is drawn and saved, and says when it is ready to go on', async () => {
    const { calls } = setup({ 'PUT /images/i1/regions': () => ({ body: { project_version: 2, regions: [region({ id: 'n' })] } }) })
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)
    const todo = await screen.findByRole('region', { name: 'What to do' })
    expect(within(todo).getAllByText('Still to do:', { exact: false })).toHaveLength(3)

    fireEvent.click(part('Wall'))
    clickPhoto(100, 100)
    clickPhoto(500, 100)
    clickPhoto(500, 400)
    fireEvent.click(await screen.findByRole('button', { name: 'Finish outline' }))
    // drawn, not saved: the wall is ticked, going on is not
    expect(within(todo).getByText('1. Trace the whole wall (needed)').parentElement).toHaveTextContent('Done:')
    expect(within(todo).getByText('3. Press Save, then Next').parentElement).toHaveTextContent('Still to do:')
    expect(within(todo).getByText('Walls 1, Windows 0, Doors 0')).toBeInTheDocument()
    expect(within(todo).queryByText(/ready to go on/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true))
    expect(await within(todo).findByText(/Your wall is saved. You are ready to go on: press Next./)).toBeInTheDocument()
    expect(within(todo).getByText('3. Press Save, then Next').parentElement).toHaveTextContent('Done:')
  })

  it('counts windows and doors, and does not call a window alone enough', async () => {
    setup(
      {},
      { regions: [region({ id: 'a', label: 'window' }), region({ id: 'b', label: 'window', z_order: 1 }), region({ id: 'c', label: 'door', z_order: 2 })] },
    )
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)
    const todo = await screen.findByRole('region', { name: 'What to do' })
    expect(within(todo).getByText('Walls 0, Windows 2, Doors 1')).toBeInTheDocument()
    expect(within(todo).getByText('1. Trace the whole wall (needed)').parentElement).toHaveTextContent('Still to do:')
    expect(within(todo).getByText(/2\. Trace each window and door/).parentElement).toHaveTextContent('Done:')
    expect(within(todo).queryByText(/ready to go on/)).toBeNull()
  })

  it('changes what an outline is and saves it with the version it loaded', async () => {
    const { calls } = setup(
      { 'PUT /images/i1/regions': () => ({ body: { project_version: 8, regions: [region({ label: 'door' })] } }) },
      { regions: [region()], version: 7 },
    )
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)

    await pickOutline('Wall')
    fireEvent.change(await screen.findByLabelText('What is it?'), { target: { value: 'door' } })
    expect(screen.getByText('Not saved yet')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('All changes saved')).toBeInTheDocument()
    const put = calls.find((c) => c.method === 'PUT')!
    expect(put.path).toBe('/images/i1/regions')
    const body = put.body as { version: number; regions: { id: string; label: string; attributes: object }[] }
    expect(body.version).toBe(7)
    expect(body.regions).toHaveLength(1)
    expect(body.regions[0]).toMatchObject({ id: 'r1', label: 'door', attributes: { treat_as_opening: true } })
  })

  it('shows only the change-it control and Delete for a selected outline, the rest under More options', async () => {
    setup({}, { regions: [region({ label: 'window', attributes: { treat_as_opening: true } })] })
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)
    await pickOutline('Window')

    const panel = await screen.findByRole('region', { name: 'Selected outline' })
    expect(within(panel).getByLabelText('What is it?')).toBeVisible()
    expect(within(panel).getByRole('button', { name: 'Delete outline' })).toBeVisible()
    for (const folded of [
      within(panel).getByLabelText('Cut it out of the wall area'),
      within(panel).getByRole('button', { name: 'Bring forward' }),
      within(panel).getByRole('button', { name: 'Send back' }),
    ]) {
      expect(folded.closest('details')).not.toHaveAttribute('open')
      expect(folded).not.toBeVisible()
    }
    fireEvent.click(within(panel).getByText('More options'))
    expect(within(panel).getByLabelText('Cut it out of the wall area')).toBeVisible()
    expect(within(panel).getByRole('button', { name: 'Bring forward' })).toBeVisible()
  })

  it('deletes an outline and brings it back with undo', async () => {
    setup({}, { regions: [region()] })
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)

    await pickOutline('Wall')
    fireEvent.click(await screen.findByRole('button', { name: 'Delete outline' }))
    expect(await screen.findByText(/no outlines yet/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByRole('region', { name: 'Outlines' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'More tools' }))
    fireEvent.click(screen.getByRole('button', { name: 'Redo' }))
    expect(await screen.findByText(/no outlines yet/i)).toBeInTheDocument()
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

    await pickOutline('Compound wall')
    fireEvent.click(await screen.findByLabelText('Count both sides'))
    await pickOutline('Pillar')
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

    await pickOutline('Railing')
    const field = await screen.findByLabelText(/railing height \(ft\)/i)
    expect(field).toHaveValue(3.28)
    fireEvent.change(field, { target: { value: '4' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true))
    const saved = (calls.find((c) => c.method === 'PUT')!.body as { regions: { attributes: { height_m: number } }[] }).regions[0]
    expect(saved.attributes.height_m).toBeCloseTo(1.219, 2)
  })

  it('cancels a drawing with Escape', async () => {
    setup()
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)
    fireEvent.click(await screen.findByRole('button', { name: 'Wall' }))
    clickPhoto(300, 200)
    fireEvent.keyDown(screen.getByRole('toolbar', { name: 'Tools' }), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Drawing an outline' })).toBeNull())
    expect(part('Wall')).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText(/no outlines yet/i)).toBeInTheDocument()
  })

  it('says so when the project changed in another window, and reloads', async () => {
    let loads = 0
    const { calls } = setup({
      'GET /images/i1/regions': () => {
        loads += 1
        return { body: { project_version: loads === 1 ? 1 : 5, regions: [region()] } }
      },
      'PUT /images/i1/regions': () => ({ status: 409, body: { error_code: 'VERSION_CONFLICT', message: 'x' } }),
    })
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)
    await pickOutline('Wall')
    fireEvent.change(await screen.findByLabelText('What is it?'), { target: { value: 'custom_zone' } })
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

  it('shows a beginner only Outline with help, Undo, More tools and Save, and says whether the work is saved', async () => {
    setup({}, { regions: [region()] })
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)

    const toolbar = await screen.findByRole('toolbar', { name: 'Tools' })
    expect(within(toolbar).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual([
      'Outline with help',
      'Undo',
      'More tools',
      'Save',
    ])
    expect(within(toolbar).getByRole('button', { name: 'Undo' })).toBeDisabled()
    expect(within(toolbar).getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(within(toolbar).getByText('All changes saved')).toBeInTheDocument()
    expect(await screen.findByText('All changes saved')).toBeInTheDocument() // the header, via useReportSaveState

    // the other tools are one press away
    fireEvent.click(within(toolbar).getByRole('button', { name: 'More tools' }))
    for (const name of ['Select and edit', 'Move the photo', 'Redo', 'Fit to screen']) {
      expect(within(toolbar).getByRole('button', { name })).toBeInTheDocument()
    }
    expect(within(toolbar).getByRole('button', { name: 'Select and edit' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(within(toolbar).getByRole('button', { name: 'Move the photo' }))
    expect(within(toolbar).getByRole('button', { name: 'Move the photo' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(toolbar).getByRole('button', { name: 'Select and edit' })).toHaveAttribute('aria-pressed', 'false')

    await pickOutline('Wall')
    fireEvent.change(await screen.findByLabelText('What is it?'), { target: { value: 'door' } })
    expect(within(toolbar).getByText('Not saved yet')).toBeInTheDocument()
    expect(screen.getByText('Not saved yet')).toBeInTheDocument() // the header
    expect(within(toolbar).getByRole('button', { name: 'Save' })).toBeEnabled()
  })

  it('moves between the tools with the arrow keys', async () => {
    setup()
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)
    const toolbar = await screen.findByRole('toolbar', { name: 'Tools' })
    fireEvent.click(within(toolbar).getByRole('button', { name: 'More tools' }))
    const select = within(toolbar).getByRole('button', { name: 'Select and edit' })
    select.focus()
    fireEvent.keyDown(select, { key: 'ArrowRight' })
    expect(within(toolbar).getByRole('button', { name: 'Move the photo' })).toHaveFocus()
    fireEvent.keyDown(within(toolbar).getByRole('button', { name: 'Move the photo' }), { key: 'ArrowLeft' })
    expect(select).toHaveFocus()
  })

  it('undoes and redoes with the keyboard', async () => {
    setup({}, { regions: [region()] })
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)
    await pickOutline('Wall')
    fireEvent.click(await screen.findByRole('button', { name: 'Delete outline' }))
    expect(await screen.findByText(/no outlines yet/i)).toBeInTheDocument()

    const toolbar = screen.getByRole('toolbar', { name: 'Tools' })
    fireEvent.keyDown(toolbar, { key: 'z', ctrlKey: true })
    expect(await screen.findByRole('region', { name: 'Outlines' })).toBeInTheDocument()
    fireEvent.keyDown(toolbar, { key: 'z', ctrlKey: true, shiftKey: true })
    expect(await screen.findByText(/no outlines yet/i)).toBeInTheDocument()
  })

  it('keeps the outlines list small and secondary, groups them by part, and hides a kind of part from the photo', async () => {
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

    const card = await screen.findByRole('region', { name: 'Outlines' })
    expect(card.querySelector('details')).not.toHaveAttribute('open') // folded away until asked for
    expect(within(card).getByText('Outlines on this photo')).toBeInTheDocument()
    fireEvent.click(within(card).getByText('Outlines on this photo'))
    const list = outlines()
    expect(list.getAllByRole('button', { name: 'Window' })).toHaveLength(2)
    expect(list.getByRole('button', { name: 'Wall' })).toBeInTheDocument()

    const lines = () => Konva.stages[Konva.stages.length - 1].find('Line').length
    await waitFor(() => expect(lines()).toBe(3))
    const toggle = list.getByRole('checkbox', { name: 'Show Window' })
    expect(toggle).toBeChecked()
    fireEvent.click(toggle)
    expect(toggle).not.toBeChecked()
    await waitFor(() => expect(lines()).toBe(1)) // only the wall is left on the photo
    expect(list.getAllByText('Hidden')).toHaveLength(2)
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

    expect(await screen.findByText('Walls 0, Windows 0, Doors 1')).toBeInTheDocument()
    expect(calls.some((c) => c.path === '/images/i2/regions')).toBe(true)
    expect(screen.getByRole('button', { name: 'Photo 2, Left side' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('warns before the page is closed with changes that are not saved', async () => {
    setup({}, { regions: [region()] })
    renderApp('/projects/p1')
    await openStep(/3\. Outline the parts/)
    await pickOutline('Wall')

    const clean = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(clean)
    expect(clean.defaultPrevented).toBe(false)

    fireEvent.change(await screen.findByLabelText('What is it?'), { target: { value: 'door' } })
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
    await pickOutline('Wall')
    fireEvent.change(await screen.findByLabelText('What is it?'), { target: { value: 'door' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    // beside the Save button (the project header leaves its own out on this step)
    await waitFor(() => expect(screen.getAllByText("Couldn't save")).toHaveLength(1))
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
    fireEvent.change(screen.getByLabelText('What is it?'), { target: { value: 'window' } })
    expect(screen.getByText('Not saved yet')).toBeInTheDocument()
  })
})

describe('Measure step', () => {
  // the wall as step 3 leaves it: outlined and saved, on no wall frame yet
  const outlinedOnly = [region({ points: [[150, 200], [850, 200], [850, 900], [150, 900]] })]
  const planesPut = { 'PUT /images/i1/planes': () => ({ body: { project_version: 2, planes: [plane({ status: 'calibrated', scale_x: 0.008 })] } }) }
  const regionsPut = { 'PUT /images/i1/regions': () => ({ body: { project_version: 3, regions: [] } }) }
  const open = async () => {
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)
    return screen.findByLabelText('Width (ft)')
  }

  it('makes the wall frame by itself from the wall outline, and asks one question: how big is the wall', async () => {
    const { calls } = setup({ ...planesPut, ...regionsPut }, { regions: outlinedOnly })
    const width = await open()

    // no tabs, no frame to add: the frame is on the photo already, nothing is waiting to be saved
    expect(screen.queryByRole('tab')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add a wall' })).toBeNull()
    expect(screen.getByText('How big is the wall?')).toBeInTheDocument()
    expect(screen.getByLabelText('Height (ft)')).toBeInTheDocument()
    expect(screen.getByText('Wall corners: drag the four dots to the four corners of the wall, where it meets the ground and the roof line.')).toBeInTheDocument()
    expect(await screen.findByText('All changes saved')).toBeInTheDocument()
    const stage = Konva.stages[Konva.stages.length - 1]
    await waitFor(() => expect(stage.find('Circle').filter((c) => c.draggable())).toHaveLength(4)) // the four corner handles

    fireEvent.change(width, { target: { value: '26.25' } })
    fireEvent.change(screen.getByLabelText('Height (ft)'), { target: { value: '19.69' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(calls.some((c) => c.method === 'PUT' && c.path === '/images/i1/regions')).toBe(true))
    const put = calls.find((c) => c.method === 'PUT' && c.path === '/images/i1/planes')!
    const body = put.body as { version: number; planes: { name: string; side: string; corners: number[][]; calibration: { method: string; width_m: number; height_m: number } }[] }
    expect(body.version).toBe(1)
    expect(body.planes).toHaveLength(1)
    expect(body.planes[0].name).toBe('Wall 1')
    expect(body.planes[0].side).toBe('front') // the side the photo shows
    expect(body.planes[0].corners).toEqual([[150, 200], [850, 200], [850, 900], [150, 900]]) // the four points of the outline
    expect(body.planes[0].calibration.method).toBe('A')
    expect(body.planes[0].calibration.width_m).toBeCloseTo(8.0, 1)
    expect(body.planes[0].calibration.height_m).toBeCloseTo(6.0, 1)
  })

  it('makes the frame of an outline that also holds a roof and steps from the wall body, and says it is a guess', async () => {
    // a wall with a roof peak above it (y 100) and steps below it (y 900): the wall itself is y 300 to 800
    const outline = [[100, 300], [500, 100], [900, 300], [900, 800], [600, 800], [500, 900], [400, 800], [100, 800]]
    const { calls } = setup({ ...planesPut, ...regionsPut }, { regions: [region({ points: outline })] })
    fireEvent.change(await open(), { target: { value: '20' } })
    expect(screen.getByText('Check the four corners')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Height (ft)'), { target: { value: '15' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(calls.some((c) => c.path === '/images/i1/planes' && c.method === 'PUT')).toBe(true))
    const planes = (calls.find((c) => c.path === '/images/i1/planes' && c.method === 'PUT')!.body as { planes: { corners: number[][] }[] }).planes
    expect(planes).toHaveLength(1)
    const [tl, tr, br, bl] = planes[0].corners
    expect(tl[1]).toBeGreaterThan(260) // the eaves, not the peak
    expect(tl[1]).toBeLessThan(320)
    expect(bl[1]).toBeGreaterThan(780) // the wall's base, not the point of the steps
    expect(bl[1]).toBeLessThan(820)
    expect(tl[0]).toBeLessThan(150)
    expect(tr[0]).toBeGreaterThan(850)
    expect(br[0]).toBeCloseTo(900, -1)
    fireEvent.click(screen.getByRole('button', { name: 'The corners look right' }))
    expect(screen.queryByText('Check the four corners')).toBeNull()
  })

  it('does not call a frame a guess when the wall was outlined with four corners', async () => {
    setup({ ...planesPut, ...regionsPut }, { regions: [region({ points: [[100, 100], [500, 100], [500, 400], [100, 400]] })] })
    await open()
    expect(screen.queryByText('Check the four corners')).toBeNull()
  })

  it('makes one frame for each wall outline, named Wall 1 and Wall 2, and leaves a frame the person already has alone', async () => {
    const { calls } = setup(
      { ...planesPut, ...regionsPut },
      {
        planes: [plane({ id: 'mine', name: 'Wall 1', corners: [[10, 10], [400, 10], [400, 400], [10, 400]] })],
        regions: [
          region({ id: 'held', plane_id: 'mine', points: [[20, 20], [380, 20], [380, 380], [20, 380]] }),
          region({ id: 'loose', plane_id: null, points: [[600, 100], [1000, 100], [1000, 500], [600, 500]], z_order: 1 }),
        ],
      },
    )
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)
    const picker = await screen.findByRole('list', { name: 'Walls in this photo' })
    expect(within(picker).getAllByRole('button').map((b) => b.textContent)).toEqual(['Wall 1needs a size', 'Wall 2needs a size'])

    fireEvent.click(within(picker).getByRole('button', { name: /Wall 2/ }))
    fireEvent.change(await screen.findByLabelText('Width (ft)'), { target: { value: '12' } })
    fireEvent.change(screen.getByLabelText('Height (ft)'), { target: { value: '9' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(calls.some((c) => c.path === '/images/i1/planes' && c.method === 'PUT')).toBe(true))
    const sent = (calls.find((c) => c.path === '/images/i1/planes' && c.method === 'PUT')!.body as { planes: { id: string; name: string; corners: number[][] }[] }).planes
    expect(sent.map((p) => p.name)).toEqual(['Wall 1', 'Wall 2'])
    expect(sent[0]).toMatchObject({ id: 'mine', corners: [[10, 10], [400, 10], [400, 400], [10, 400]] }) // untouched
    expect(sent[1].corners).toEqual([[600, 100], [1000, 100], [1000, 500], [600, 500]])
  })

  it('makes no frame when the wall is already on one, or when there is no wall outline', async () => {
    setup({}, { planes: [plane()], regions: [region({ plane_id: 'pl1' })] })
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)
    await screen.findByLabelText('Width (ft)')
    expect(screen.queryByRole('list', { name: 'Walls in this photo' })).toBeNull() // one frame: no picker
    expect(screen.getByText('All changes saved')).toBeInTheDocument()
  })

  it('says there is no wall to measure when the photo has no wall outline, and sends you back', async () => {
    setup()
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)
    expect(await screen.findByText('There is no wall to measure on this photo')).toBeInTheDocument()
    expect(screen.queryByLabelText('Width (ft)')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Go to Outline the parts' }))
    expect(await screen.findByRole('region', { name: 'What to do' })).toBeInTheDocument()
  })

  it('shows only the width and height, with the other ways to give the size folded away', async () => {
    setup({}, { regions: outlinedOnly })
    await open()
    const folded = screen.getByText('I do not know the size').closest('details')!
    expect(folded).not.toHaveAttribute('open')
    for (const name of ['Use my door as the ruler', 'Mark a length I know']) {
      expect(within(folded).getByRole('button', { name })).not.toBeVisible()
    }
    // none of the old controls
    for (const old of [/percent|±/i, /I know just one length/, /I measured one length/]) {
      expect(screen.queryByLabelText(old)).toBeNull()
    }
    expect(screen.queryByLabelText('Name')).toBeNull()
    expect(screen.queryByLabelText('Which side?')).toBeNull()
  })

  it('will not save a half-filled size, and says what is missing', async () => {
    const { calls } = setup({}, { regions: outlinedOnly })
    const width = await open()
    fireEvent.change(width, { target: { value: '20' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/real width and height/)
    expect(calls.some((c) => c.method === 'PUT')).toBe(false)

    // and it goes away with the next edit
    fireEvent.change(screen.getByLabelText('Height (ft)'), { target: { value: '12' } })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('takes the size in feet and stores it in metres', async () => {
    const { calls } = setup({ ...planesPut, ...regionsPut }, { regions: outlinedOnly })
    const width = await open()
    fireEvent.change(width, { target: { value: '10' } })
    expect(width).toHaveValue(10)
    fireEvent.change(screen.getByLabelText('Height (ft)'), { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(calls.some((c) => c.path === '/images/i1/planes' && c.method === 'PUT')).toBe(true))
    const cal = (calls.find((c) => c.path === '/images/i1/planes' && c.method === 'PUT')!.body as { planes: { calibration: { width_m: number; height_m: number } }[] }).planes[0].calibration
    expect(cal.width_m).toBeCloseTo(3.048, 2)
    expect(cal.height_m).toBeCloseTo(1.524, 2)
  })

  it('uses a door as the ruler only when a door is outlined on the wall, and says it is rough', async () => {
    setup(
      {},
      {
        regions: [
          ...outlinedOnly,
          region({ id: 'd', label: 'door', z_order: 1, points: [[200, 500], [260, 500], [260, 700], [200, 700]] }),
        ],
      },
    )
    await open()
    fireEvent.click(screen.getByText('I do not know the size'))
    const door = screen.getByRole('button', { name: 'Use my door as the ruler' })
    expect(door).toBeEnabled()
    expect(screen.getByText(/takes the door to be about 3 ft × 7 ft. A rough guess/i)).toBeInTheDocument()
    fireEvent.click(door)

    // the fields for typing are gone, the honest note is there
    expect(screen.queryByLabelText('Width (ft)')).toBeNull()
    const note = await screen.findByText(/the result is only as good as the door is standard/i)
    const text = note.parentElement!.textContent ?? ''
    expect(text).toMatch(/3 ft × 7 ft/)
    expect(text).toMatch(/30%/)
    expect(text).toMatch(/not for a wrongly typed length/)
    expect(text).toMatch(/15% too low gives an area about 13% too small/)
    expect(screen.getByText('Not saved yet')).toBeInTheDocument()

    // and the way back
    fireEvent.click(screen.getByRole('button', { name: 'Type the width and height instead' }))
    expect(await screen.findByLabelText('Width (ft)')).toBeInTheDocument()
    expect(screen.queryByText(/only as good as the door is standard/i)).toBeNull()
  })

  it('sends the door as a 3 ft by 7 ft ruler when saved', async () => {
    const { calls } = setup(
      { ...planesPut, ...regionsPut },
      {
        regions: [
          ...outlinedOnly,
          region({ id: 'd', label: 'door', z_order: 1, points: [[200, 500], [260, 500], [260, 700], [200, 700]] }),
        ],
      },
    )
    await open()
    fireEvent.click(screen.getByText('I do not know the size'))
    fireEvent.click(screen.getByRole('button', { name: 'Use my door as the ruler' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(calls.some((c) => c.path === '/images/i1/planes' && c.method === 'PUT')).toBe(true))
    const cal = (calls.find((c) => c.path === '/images/i1/planes' && c.method === 'PUT')!.body as { planes: { calibration: { method: string; references: { axis: string; length_m: number }[] } }[] }).planes[0].calibration
    expect(cal.method).toBe('B-default')
    expect(cal.references.map((r) => [r.axis, Number(r.length_m.toFixed(2))])).toEqual([['horizontal', 0.91], ['vertical', 2.13]])
  })

  it('switches the door ruler off, with the reason, when no door is outlined on the wall', async () => {
    // a door far outside the wall does not count
    setup({}, { regions: [...outlinedOnly, region({ id: 'd', label: 'door', z_order: 1, points: [[950, 950], [990, 950], [990, 990], [950, 990]] })] })
    await open()
    fireEvent.click(screen.getByText('I do not know the size'))
    expect(screen.getByRole('button', { name: 'Use my door as the ruler' })).toBeDisabled()
    expect(screen.getByText('Outline a door on this wall in step 3 to use this.')).toBeInTheDocument()
    expect(screen.queryByText(/only as good as the door is standard/i)).toBeNull()
  })

  it('marks one length on the photo and asks for its real length', async () => {
    setup({}, { regions: outlinedOnly })
    await open()
    fireEvent.click(screen.getByText('I do not know the size'))
    fireEvent.click(screen.getByRole('button', { name: 'Mark a length I know' }))
    expect(screen.getByText(/click two points on the photo along the length you know/i)).toBeInTheDocument()
    clickPhoto(200, 700)
    clickPhoto(300, 700)

    const field = await screen.findByLabelText(/real length of the across line/i)
    fireEvent.change(field, { target: { value: '3' } })
    expect(field).toHaveValue(3)
    expect(screen.getByText('Not saved yet')).toBeInTheDocument()
    // one length is all that is needed on a wall seen straight on
    expect(screen.queryByRole('button', { name: /^Mark a length$/ })).toBeNull()
    expect(screen.queryByLabelText(/real length of the upward line/i)).toBeNull()
  })

  it('works out which way a marked length runs from the two clicks', async () => {
    setup({}, { regions: outlinedOnly })
    await open()
    fireEvent.click(screen.getByText('I do not know the size'))
    fireEvent.click(screen.getByRole('button', { name: 'Mark a length I know' }))
    clickPhoto(400, 300)
    clickPhoto(410, 600)
    expect(await screen.findByLabelText(/real length of the upward line/i)).toBeInTheDocument()
  })

  it('refuses a single length on a wall seen from a steep angle: it asks for one across and one up', async () => {
    setup({}, { planes: [plane({ oblique: true })], regions: [region({ plane_id: 'pl1' })] })
    await open()
    fireEvent.click(screen.getByText('I do not know the size'))
    fireEvent.click(screen.getByRole('button', { name: 'Mark a length I know' }))
    expect(screen.getByText(/this wall is seen from a steep angle/i)).toBeInTheDocument()

    clickPhoto(200, 700)
    clickPhoto(400, 700)
    expect(await screen.findByLabelText(/real length of the across line/i)).toBeInTheDocument()
    // a second line is still wanted, and it is the one going up
    fireEvent.click(screen.getByRole('button', { name: 'Mark a length up' }))
    clickPhoto(200, 700)
    clickPhoto(200, 500)
    expect(await screen.findByLabelText(/real length of the upward line/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mark a length up' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Mark a length across' })).toBeNull()
  })

  it('says which walls have a size when there are several, and picks one', async () => {
    setup(
      {},
      {
        planes: [plane(), plane({ id: 'pl2', name: 'Side wall', side: 'left', calibration: { method: 'A', width_m: 5, height_m: 3, references: [] } })],
        regions: [region({ plane_id: 'pl1' })],
      },
    )
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)
    const walls = await screen.findByRole('list', { name: 'Walls in this photo' })
    expect(within(walls).getByRole('button', { name: /Front wall/ })).toHaveAttribute('aria-pressed', 'true')
    expect(within(walls).getByText('needs a size')).toBeInTheDocument()
    expect(within(walls).getByText('size given')).toBeInTheDocument()

    fireEvent.click(within(walls).getByRole('button', { name: /Side wall/ }))
    expect(screen.getByLabelText('Width (ft)')).toHaveValue(16.4) // 5 m
  })

  it('adds another wall and deletes a wall frame from More options, and undo brings it back', async () => {
    setup({}, { planes: [plane()], regions: [region({ plane_id: 'pl1' })] })
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)
    await screen.findByLabelText('Width (ft)')
    const more = screen.getByRole('region', { name: 'More about measuring' })
    expect(within(more).getByRole('button', { name: 'Add another wall' })).not.toBeVisible() // folded away
    fireEvent.click(within(more).getByText('More options'))

    fireEvent.click(within(more).getByRole('button', { name: 'Add another wall' }))
    expect(await screen.findByRole('list', { name: 'Walls in this photo' })).toBeInTheDocument()
    fireEvent.click(within(more).getByRole('button', { name: 'Delete this wall frame' }))
    expect(screen.queryByRole('list', { name: 'Walls in this photo' })).toBeNull()
    fireEvent.click(within(screen.getByRole('toolbar', { name: 'Tools' })).getByRole('button', { name: 'Undo' }))
    expect(await screen.findByRole('list', { name: 'Walls in this photo' })).toBeInTheDocument()
  })

  it('says which side of the house the wall is, from More options', async () => {
    const { calls } = setup(
      { ...planesPut, ...regionsPut },
      { planes: [plane({ side: null })], regions: [region({ plane_id: 'pl1' })] },
    )
    renderApp('/projects/p1')
    await openStep(/4\. Measure/)
    fireEvent.change(await screen.findByLabelText('Which side of the house is this wall?'), { target: { value: 'right' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(calls.some((c) => c.path === '/images/i1/planes' && c.method === 'PUT')).toBe(true))
    expect((calls.find((c) => c.path === '/images/i1/planes' && c.method === 'PUT')!.body as { planes: { side: string }[] }).planes[0].side).toBe('right')
  })

  it('shows the toolbar without the outlining tools', async () => {
    setup({}, { regions: outlinedOnly })
    await open()
    const toolbar = await screen.findByRole('toolbar', { name: 'Tools' })
    expect(within(toolbar).queryByRole('button', { name: 'Outline with help' })).toBeNull()
    expect(within(toolbar).getByRole('button', { name: 'Undo' })).toBeInTheDocument()
    expect(within(toolbar).getByRole('button', { name: 'Save' })).toBeInTheDocument()
  })

  describe('the result', () => {
    const measured = (extra: Record<string, unknown> = {}) => ({
      'GET /projects/p1/measurements': () => ({
        body: {
          project_version: 3,
          totals: { wall: { count: 1, area_m2: 100, area_low_m2: 94, area_high_m2: 106, length_m: 0 } },
          sides: [{ id: 's1', name: 'front', mode: 'photo', copy_of: null, planes: [outlinedWall], warnings: [], totals: {} }],
          warnings: [],
          ...extra,
        },
      }),
    })

    it('shows walls, windows and doors in square feet first, with how far off they could be in plain words', async () => {
      setup(
        {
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
        },
        { regions: outlinedOnly },
      )
      await open()
      const panel = await screen.findByRole('region', { name: 'Measurements' })
      expect(await within(panel).findByText('Walls (2)')).toBeInTheDocument()
      expect(within(panel).getByText('1,076 sq ft')).toBeInTheDocument()
      expect(within(panel).getByText('100 m²')).toBeInTheDocument()
      expect(within(panel).getByText('about 6% either way')).toBeInTheDocument()
      expect(within(panel).getByText('Windows (4)')).toBeInTheDocument()
      expect(within(panel).getByText('86 sq ft')).toBeInTheDocument()
      expect(within(panel).getByText('Doors')).toBeInTheDocument()
      expect(within(panel).getByText('None outlined')).toBeInTheDocument() // no door
      expect(within(panel).getByText('Pillars (2)')).toBeInTheDocument()
      expect(within(panel).getByText('Railings (1)')).toBeInTheDocument()
      expect(within(panel).queryByText(/±/)).toBeNull() // no plus-minus signs
      expect(within(panel).queryByRole('table')).toBeNull()
    })

    it('tells you what to do when nothing is measured yet', async () => {
      setup(
        { 'GET /projects/p1/measurements': () => ({ body: { project_version: 1, sides: [], totals: {}, warnings: [{ code: 'REGION_NOT_ON_A_WALL', label: 'wall' }] } }) },
        { regions: outlinedOnly },
      )
      await open()
      const panel = await screen.findByRole('region', { name: 'Measurements' })
      expect(await within(panel).findByText(/nothing is measured yet. Type the size of the wall above, then press Save/i)).toBeInTheDocument()
    })

    it('puts everything to look at in one notice with at most three bullets', async () => {
      setup(
        {
          // every side has a photo, so nothing is said about sides elsewhere
          'GET /projects/p1/sides': () => ({ body: sides.map((x) => ({ ...x, image_count: 1 })) }),
          ...measured({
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
          }),
        },
        { regions: outlinedOnly },
      )
      await open()
      const panel = await screen.findByRole('region', { name: 'Measurements' })
      expect(await within(panel).findByText('A few things to look at')).toBeInTheDocument()
      expect(within(panel).getAllByRole('listitem')).toHaveLength(3)
      expect(within(panel).getAllByText(/a wall has no size yet/i)).toHaveLength(1)
      expect(within(panel).getAllByText(/taller than the number of storeys/i)).toHaveLength(1)
      expect(within(panel).getByText(/no measured wall yet for this side/i)).toBeInTheDocument()
      expect(within(panel).getByText('Left side:')).toBeInTheDocument()
      expect(within(panel).getByText(/and 1 more/i)).toBeInTheDocument() // the fourth is not a fourth bullet
      expect(within(panel).queryByText(/things to check/i)).toBeNull()
      expect(screen.queryByText('Needs a look')).toBeNull()
    })

    it('shows one warning as one calm bullet, and nothing when there is nothing to check', async () => {
      setup(measured({ warnings: [{ code: 'REGION_TINY' }] }), { regions: outlinedOnly })
      await open()
      const panel = await screen.findByRole('region', { name: 'Measurements' })
      expect(await within(panel).findByText('One thing to look at')).toBeInTheDocument()
      expect(within(panel).getAllByRole('listitem')).toHaveLength(1)
    })

    it('shows no notice at all when there is nothing to look at', async () => {
      setup(measured(), { regions: outlinedOnly })
      await open()
      const panel = await screen.findByRole('region', { name: 'Measurements' })
      await within(panel).findByText('Walls (1)')
      expect(within(panel).queryByText(/to look at/i)).toBeNull()
    })

    it('says a side left out is on purpose, calmly', async () => {
      setup(
        measured({
          sides: [
            { id: 's1', name: 'front', mode: 'photo', copy_of: null, planes: [outlinedWall], warnings: [], totals: {} },
            { id: 's4', name: 'rear', mode: 'excluded', copy_of: null, planes: [], totals: {}, warnings: [{ code: 'SIDE_EXCLUDED' }] },
          ],
        }),
        { regions: outlinedOnly },
      )
      await open()
      const panel = await screen.findByRole('region', { name: 'Measurements' })
      expect(await within(panel).findByText(/left out of the estimate on purpose: back/i)).toBeInTheDocument()
      expect(within(panel).queryByText(/to look at/i)).toBeNull()
    })

    it('says the figures are from the last save while there are unsaved changes', async () => {
      setup({}, { regions: outlinedOnly })
      const width = await open()
      fireEvent.change(width, { target: { value: '20' } })
      expect(await screen.findByText('These figures are from your last save. Save to update them.')).toBeInTheDocument()
    })
  })

  describe('the other sides', () => {
    it('says in one paragraph that only the front is measured, with two buttons', async () => {
      setup({}, { regions: outlinedOnly })
      await open()
      const other = await screen.findByRole('region', { name: 'Other sides of the house' })
      expect(within(other).getByText('Only the front is measured, so the estimate covers just that.')).toBeInTheDocument()
      expect(within(other).getByRole('button', { name: 'Treat the other sides as the same as the front' })).toBeInTheDocument()
      expect(within(other).getByRole('button', { name: 'Leave the other sides out' })).toBeInTheDocument()
      // not one card per side, and no "needs a look" badges
      expect(screen.queryByText('Needs a look')).toBeNull()
    })

    it('treats the other sides as the same as the front: copy, with the version passed along', async () => {
      const { calls } = setup(
        {
          'PATCH /projects/p1/sides/s2': () => ({ body: { ...sides[1], mode: 'copy', copy_of_side_id: 's1', project_version: 6 } }),
          'PATCH /projects/p1/sides/s3': () => ({ body: { ...sides[2], mode: 'copy', copy_of_side_id: 's1', project_version: 7 } }),
          'PATCH /projects/p1/sides/s4': () => ({ body: { ...sides[3], mode: 'copy', copy_of_side_id: 's1', project_version: 8 } }),
        },
        { regions: outlinedOnly, version: 5 },
      )
      await open()
      fireEvent.click(await screen.findByRole('button', { name: 'Treat the other sides as the same as the front' }))
      await waitFor(() => expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(3))
      expect(calls.filter((c) => c.method === 'PATCH').map((c) => [c.path, c.body])).toEqual([
        ['/projects/p1/sides/s2', { version: 5, mode: 'copy', copy_of_side_id: 's1' }],
        ['/projects/p1/sides/s3', { version: 6, mode: 'copy', copy_of_side_id: 's1' }],
        ['/projects/p1/sides/s4', { version: 7, mode: 'copy', copy_of_side_id: 's1' }],
      ])
    })

    it('reloads the project afterwards, so the next steps save with the new version (not a stale one)', async () => {
      const { calls } = setup(
        {
          'PATCH /projects/p1/sides/s2': () => ({ body: { ...sides[1], mode: 'excluded', project_version: 2 } }),
          'PATCH /projects/p1/sides/s3': () => ({ body: { ...sides[2], mode: 'excluded', project_version: 3 } }),
          'PATCH /projects/p1/sides/s4': () => ({ body: { ...sides[3], mode: 'excluded', project_version: 4 } }),
        },
        { regions: outlinedOnly },
      )
      await open()
      const projectReads = () => calls.filter((c) => c.method === 'GET' && c.path === '/projects/p1').length
      const before = projectReads()
      fireEvent.click(await screen.findByRole('button', { name: 'Leave the other sides out' }))
      await waitFor(() => expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(3))
      await waitFor(() => expect(projectReads()).toBeGreaterThan(before))
    })

    it('leaves the other sides out', async () => {
      const { calls } = setup(
        {
          'PATCH /projects/p1/sides/s2': () => ({ body: { ...sides[1], mode: 'excluded', project_version: 2 } }),
          'PATCH /projects/p1/sides/s3': () => ({ body: { ...sides[2], mode: 'excluded', project_version: 3 } }),
          'PATCH /projects/p1/sides/s4': () => ({ body: { ...sides[3], mode: 'excluded', project_version: 4 } }),
        },
        { regions: outlinedOnly },
      )
      await open()
      fireEvent.click(await screen.findByRole('button', { name: 'Leave the other sides out' }))
      await waitFor(() => expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(3))
      expect(calls.filter((c) => c.method === 'PATCH').map((c) => c.body)).toEqual([
        { version: 1, mode: 'excluded' },
        { version: 2, mode: 'excluded' },
        { version: 3, mode: 'excluded' },
      ])
    })

    it('says nothing about sides when every side has a photo, or when the person already chose', async () => {
      setup({ 'GET /projects/p1/sides': () => ({ body: sides.map((s) => ({ ...s, image_count: 1 })) }) }, { regions: outlinedOnly })
      await open()
      await screen.findByRole('region', { name: 'Measurements' })
      await waitFor(() => expect(screen.getByLabelText(/what to do with the back/i)).toBeInTheDocument())
      expect(screen.queryByRole('region', { name: 'Other sides of the house' })).toBeNull()
    })

    it('says nothing once the other sides have been dealt with', async () => {
      setup({ 'GET /projects/p1/sides': () => ({ body: [sides[0], { ...sides[1], mode: 'copy', copy_of_side_id: 's1' }, { ...sides[2], mode: 'excluded' }, { ...sides[3], mode: 'manual' }] }) }, { regions: outlinedOnly })
      await open()
      await waitFor(() => expect(screen.getByLabelText(/what to do with the back/i)).toBeInTheDocument())
      expect(screen.queryByRole('region', { name: 'Other sides of the house' })).toBeNull()
    })

    it('names the sides that are measured when there are two', async () => {
      setup({ 'GET /projects/p1/sides': () => ({ body: [sides[0], { ...sides[1], image_count: 1 }, sides[2], sides[3]] }) }, { regions: outlinedOnly })
      await open()
      expect(await screen.findByText('Only the front and the left side are measured, so the estimate covers just those.')).toBeInTheDocument()
    })

    it('keeps the detail of each side, typing a size by hand included, under More options', async () => {
      const { calls } = setup(
        { 'PATCH /projects/p1/sides/s4': () => ({ body: { ...sides[3], mode: 'excluded', project_version: 6 } }) },
        { regions: outlinedOnly, version: 5 },
      )
      await open()
      const select = await screen.findByLabelText(/what to do with the back/i)
      expect(select.closest('details')).not.toHaveAttribute('open')
      expect(select).not.toBeVisible()
      fireEvent.click(screen.getByText('More options'))
      expect(select).toBeVisible()
      fireEvent.change(select, { target: { value: 'excluded' } })
      await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true))
      expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({ version: 5, mode: 'excluded' })
    })

    it('offers the other sides to copy, and defaults to one of them', async () => {
      const { calls } = setup(
        { 'PATCH /projects/p1/sides/s2': () => ({ body: { ...sides[1], mode: 'copy', copy_of_side_id: 's1', project_version: 2 } }) },
        { regions: outlinedOnly },
      )
      await open()
      fireEvent.change(await screen.findByLabelText(/what to do with the left side/i), { target: { value: 'copy' } })
      await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true))
      expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({ version: 1, mode: 'copy', copy_of_side_id: 's1' })
    })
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
    expect(screen.getByText('All changes saved')).toBeInTheDocument() // nothing was added yet

    fireEvent.click(screen.getByRole('button', { name: 'Use this outline' }))
    expect(await screen.findByText('Not saved yet')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true))
    const sent = (calls.find((c) => c.method === 'PUT')!.body as { regions: { source: string; label: string }[] }).regions
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ source: 'ai', label: 'wall' })
  })

  it('outlines the part chosen: choosing another part while outlining with help keeps the help on', async () => {
    setup(status(true))
    const button = await open()
    await waitFor(() => expect(button).toBeEnabled())
    fireEvent.click(button)
    expect(screen.getByText(/Click on the wall/)).toBeInTheDocument()
    fireEvent.click(part('Window'))
    expect(screen.getByRole('region', { name: 'Outline with help' })).toBeInTheDocument()
    expect(screen.getByText(/Click on the window/)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Drawing an outline' })).toBeNull()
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
    fireEvent.click(secondPart('Railing'))
    expect(screen.getByRole('button', { name: 'Outline with help' })).toBeDisabled()
    expect(screen.getByText(/Railings and roof edges are drawn by hand/)).toBeInTheDocument()
  })
})
