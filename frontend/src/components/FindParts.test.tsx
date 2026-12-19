import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import Konva from 'konva'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { image, mockApi, project, user, type Handler } from '../test/mockApi'
import { renderApp, signIn } from '../test/renderApp'
import { FindPartsCard } from './outline/FindPartsCard'

resetAfterEachTest()

type Rect = [number, number, number, number]
const box = ([x0, y0, x1, y1]: Rect) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]

const found = (label: string, rect: Rect, over: Record<string, unknown> = {}) => ({
  label,
  points: box(rect),
  score: 0.9,
  confidence: 'likely',
  note: null,
  ...over,
})

const WALL_NOTE = 'It includes the roof. Drag the top edge down to the eaves.'

/** A wall, 3 windows, 2 doors and a balcony the app is unsure of (the photo is 1200 x 900). */
const answer = {
  parts: [
    found('wall', [100, 150, 1100, 800], { note: WALL_NOTE }),
    found('window', [200, 250, 300, 350]),
    found('window', [400, 250, 500, 350]),
    found('window', [600, 250, 700, 350]),
    found('door', [800, 450, 900, 700]),
    found('door', [950, 450, 1050, 700]),
    found('balcony', [300, 400, 600, 480], { confidence: 'check', score: 0.4 }),
  ],
  seconds: 12.3,
  engine: 'owlv2+grounding-dino+mask2former+sam2.1',
}

/** A line the finder answers for a railing or a roof edge: an open line, not a closed shape. */
const foundLine = (label: string, points: number[][], over: Record<string, unknown> = {}) => ({
  label,
  geometry_type: 'polyline',
  points,
  score: 0.8,
  confidence: 'likely',
  note: null,
  ...over,
})

/** The same house with a gate, a pillar, a parapet and two lines: a railing and a roof edge. */
const richAnswer = {
  parts: [
    ...answer.parts,
    found('gate', [100, 700, 260, 800]),
    found('pillar', [90, 300, 120, 700], { confidence: 'check' }),
    found('parapet', [100, 120, 1100, 150], { geometry_type: 'polygon' }),
    foundLine('railing', [[300, 400], [450, 402], [600, 400]]),
    foundLine('roof_edge', [[100, 140], [600, 120], [1100, 140]]),
  ],
  seconds: 14.1,
  engine: 'x',
}

const existingRegion = (over: Record<string, unknown> = {}) => ({
  id: 'r1',
  image_id: 'i1',
  plane_id: null,
  label: 'window',
  geometry_type: 'polygon',
  points: box([205, 255, 305, 355]),
  z_order: 0,
  source: 'user',
  attributes: { treat_as_opening: true },
  ...over,
})

const status = (find_parts: boolean) => ({
  'GET /segmentation/status': () => ({ body: { configured: true, available: true, find_parts } }),
})

function setup(
  extra: Record<string, Handler> = {},
  opts: { regions?: unknown[]; photo?: Record<string, unknown> } = {},
) {
  signIn(user)
  return mockApi({
    'GET /projects/p1': () => ({ body: project() }),
    'GET /projects/p1/images': () => ({ body: [image(opts.photo)] }),
    'GET /images/i1/regions': () => ({ body: { project_version: 1, regions: opts.regions ?? [] } }),
    'GET /images/i1/planes': () => ({ body: { project_version: 1, planes: [] } }),
    'GET /projects/p1/sides': () => ({ body: [] }),
    'GET /projects/p1/measurements': () => ({ body: { project_version: 1, sides: [], totals: {}, warnings: [] } }),
    ...status(true),
    'POST /images/i1/find-parts': () => ({ body: answer }),
    ...extra,
  })
}

async function openStep3() {
  renderApp('/projects/p1')
  fireEvent.click(await screen.findByRole('button', { name: /3\. Outline the parts/ }))
}

const findButton = () => screen.findByRole('button', { name: 'Find the parts for me' })
const card = () => screen.findByRole('region', { name: 'Parts we found' })
const counts = (text: string) => within(screen.getByRole('region', { name: 'What to do' })).getByText(text)

async function runFind() {
  await openStep3()
  fireEvent.click(await findButton())
  return within(await card())
}

const stage = () => Konva.stages[Konva.stages.length - 1]
const dashedOutlines = () =>
  stage()
    .find('Line')
    .filter((n) => ((n as Konva.Line).dash() ?? []).length > 0) as Konva.Line[]

function clickPhoto(x: number, y: number) {
  const s = stage()
  const p = s.getAbsoluteTransform().copy().point({ x, y })
  s.setPointersPositions({ clientX: p.x, clientY: p.y } as unknown as MouseEvent)
  act(() => {
    s.fire('click', { evt: {}, target: s })
  })
}

/** Holds back the answer to find-parts until `release` is called. */
function holdFindParts(api: ReturnType<typeof setup>) {
  const original = api.fetchMock.getMockImplementation()!
  let release: () => void = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  api.fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).endsWith('/find-parts')) await gate
    return original(input, init)
  })
  return release
}

describe('Find the parts for me', () => {
  it('is shown only when the service can find parts', async () => {
    setup(status(false))
    await openStep3()
    await screen.findByRole('button', { name: 'Outline with help' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Outline with help' })).toBeEnabled())
    expect(screen.queryByRole('button', { name: 'Find the parts for me' })).toBeNull()
    expect(screen.getByRole('group', { name: 'What do you want to outline?' })).toBeInTheDocument()
  })

  it('is not shown when the status says nothing about finding parts', async () => {
    setup({ 'GET /segmentation/status': () => ({ body: { configured: true, available: true } }) })
    await openStep3()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Outline with help' })).toBeEnabled())
    expect(screen.queryByText('Find the parts for me')).toBeNull()
  })

  it('sits above the part buttons, with one line of explanation', async () => {
    setup()
    await openStep3()
    const button = await findButton()
    expect(
      screen.getByText(
        'We look at your photo and suggest the parts we can see: walls, windows, doors, balconies, pillars, gates, railings, roof edges and parapets. You check them before they are used.',
      ),
    ).toBeInTheDocument()
    const parts = screen.getByRole('group', { name: 'What do you want to outline?' })
    expect(button.compareDocumentPosition(parts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(button).toBeEnabled()
  })

  it('shows calm progress while it looks, and nothing else can be started', async () => {
    const api = setup()
    const release = holdFindParts(api)
    await openStep3()
    const button = await findButton()
    fireEvent.click(button)

    expect(await screen.findByText(/Looking at your photo… this takes about 20 seconds/)).toBeInTheDocument()
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByRole('region', { name: 'Find the parts for me' })).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByRole('region', { name: 'Find the parts for me' }).querySelector('[aria-live="polite"]')).not.toBeNull()
    expect(within(screen.getByRole('group', { name: 'What do you want to outline?' })).getByRole('button', { name: 'Wall' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Outline with help' })).toBeDisabled()

    release()
    await card()
    expect(api.calls.filter((c) => c.path === '/images/i1/find-parts')).toHaveLength(1)
    expect(screen.queryByText(/Looking at your photo/)).toBeNull()
  })

  it('lists what it found in groups, the sure ones ticked and the unsure one not', async () => {
    setup()
    const list = await runFind()
    expect(list.getByRole('heading', { name: 'We found 7 parts' })).toBeInTheDocument()
    expect(list.getByRole('group', { name: 'Wall' })).toBeInTheDocument()
    expect(list.getByRole('group', { name: 'Windows (3)' })).toBeInTheDocument()
    expect(list.getByRole('group', { name: 'Doors (2)' })).toBeInTheDocument()
    expect(list.getByRole('group', { name: 'Balconies (1)' })).toBeInTheDocument()

    for (const name of ['Wall', 'Window 1', 'Window 2', 'Window 3', 'Door 1', 'Door 2']) {
      expect(list.getByRole('checkbox', { name })).toBeChecked()
    }
    const balcony = list.getByRole('checkbox', { name: /Balcony/ })
    expect(balcony).not.toBeChecked()
    expect(balcony).toHaveAccessibleName(/^Balcony check this one$/)
    expect(list.getAllByText('check this one')).toHaveLength(1)

    // plain words: no engine name, no score, no codes
    expect(screen.queryByText(/owlv2|sam2|0\.9|score|confidence|detect|model/i)).toBeNull()
  })

  it('groups the new kinds in their own order, each with its count, and draws lines as open dashed lines', async () => {
    setup({ 'POST /images/i1/find-parts': () => ({ body: richAnswer }) })
    const list = await runFind()
    expect(list.getByRole('heading', { name: 'We found 12 parts' })).toBeInTheDocument()
    const titles = list.getAllByRole('group').map((g) => g.getAttribute('aria-label'))
    expect(titles).toEqual([
      'Wall',
      'Windows (3)',
      'Doors (2)',
      'Gates (1)',
      'Balconies (1)',
      'Pillars and columns (1)',
      'Railings (1)',
      'Roof edges (1)',
      'Parapets (1)',
    ])
    // sure ones on, "check this one" off
    for (const name of ['Gate', 'Railing', 'Roof edge', 'Parapet']) expect(list.getByRole('checkbox', { name })).toBeChecked()
    expect(list.getByRole('checkbox', { name: /^Pillar/ })).not.toBeChecked()

    // the two lines are drawn open, the shapes closed
    const dashed = dashedOutlines()
    expect(dashed).toHaveLength(12)
    expect(dashed.filter((l) => !l.closed())).toHaveLength(2)
    const railing = dashed.find((l) => !l.closed() && l.points()[0] === 300)! // the three points kept, not a chord
    expect(railing.points()).toEqual([300, 400, 450, 402, 600, 400])

    // hovering a line row thickens that line, as for the shapes
    fireEvent.mouseEnter(list.getByRole('checkbox', { name: 'Railing' }).closest('li')!)
    expect(dashed.filter((l) => l.strokeWidth() > 3.5)).toHaveLength(1)
    expect(railing.strokeWidth()).toBeGreaterThan(3.5)
  })

  it('adds a found line as an open line outline from the app, with the other new kinds, in one undo step', async () => {
    const api = setup({
      'POST /images/i1/find-parts': () => ({ body: richAnswer }),
      'PUT /images/i1/regions': (call) => ({
        body: { project_version: 2, regions: (call.body as { regions: unknown[] }).regions },
      }),
    })
    const list = await runFind()
    fireEvent.click(list.getByRole('checkbox', { name: /^Pillar/ })) // the pillar after all
    fireEvent.click(list.getByRole('button', { name: 'Add the ticked parts' }))
    await screen.findByText('Not saved yet')
    expect(counts('Walls 1, Windows 3, Doors 2, Pillars 1, Gates 1, Railings 1, Roof edges 1, Parapets 1')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.calls.some((c) => c.method === 'PUT')).toBe(true))
    const sent = (api.calls.find((c) => c.method === 'PUT')!.body as {
      regions: { label: string; source: string; geometry_type?: string; points: number[][]; attributes: object }[]
    }).regions
    const railing = sent.find((r) => r.label === 'railing')!
    expect(railing.source).toBe('ai')
    expect(railing.points).toEqual([[300, 400], [450, 402], [600, 400]]) // the open line, as it was found
    expect(railing.attributes).toEqual({ height_m: 1.0 })
    expect(sent.find((r) => r.label === 'roof_edge')!.points).toHaveLength(3)
    expect(sent.find((r) => r.label === 'roof_edge')!.attributes).toEqual({ fascia_height_m: 0.3 })
    expect(sent.find((r) => r.label === 'gate')!.attributes).toEqual({ treat_as_opening: true })
    expect(sent.find((r) => r.label === 'parapet')!.points).toHaveLength(4)
    expect(sent.every((r) => r.source === 'ai')).toBe(true)
  })

  it('takes the whole batch back with one undo', async () => {
    setup({ 'POST /images/i1/find-parts': () => ({ body: richAnswer }) })
    const list = await runFind()
    fireEvent.click(list.getByRole('button', { name: 'Add the ticked parts' }))
    await screen.findByText('Not saved yet')
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(counts('Walls 0, Windows 0, Doors 0')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled()
  })

  it('leaves out a found line that lies on a railing already outlined', async () => {
    setup(
      { 'POST /images/i1/find-parts': () => ({ body: richAnswer }) },
      {
        regions: [
          existingRegion({
            id: 'rl',
            label: 'railing',
            geometry_type: 'polyline',
            points: [[302, 404], [598, 402]],
            attributes: { height_m: 1 },
          }),
        ],
      },
    )
    const list = await runFind()
    fireEvent.click(list.getByRole('button', { name: 'Add the ticked parts' }))
    await screen.findByText('Not saved yet')
    expect(counts('Walls 1, Windows 3, Doors 2, Gates 1, Railings 1, Roof edges 1, Parapets 1')).toBeInTheDocument()
    expect(screen.getByText(/1 was already outlined, so we left it out/)).toBeInTheDocument()
  })

  it('shows the hint about the wall under its row', async () => {
    setup()
    const list = await runFind()
    const wall = list.getByRole('checkbox', { name: 'Wall' })
    expect(list.getByText(WALL_NOTE)).toBeInTheDocument()
    expect(wall).toHaveAccessibleDescription(WALL_NOTE)
  })

  it('draws every suggestion on the photo as dashed outlines, the ticked ones stronger', async () => {
    setup()
    const list = await runFind()
    expect(dashedOutlines()).toHaveLength(7)
    const faint = dashedOutlines().filter((l) => l.getParent()!.opacity() < 1)
    expect(faint).toHaveLength(1) // the balcony, not ticked

    fireEvent.click(list.getByRole('checkbox', { name: 'Window 2' }))
    expect(dashedOutlines().filter((l) => l.getParent()!.opacity() < 1)).toHaveLength(2)
    // they are not outlines yet
    expect(screen.getByText('All changes saved')).toBeInTheDocument()
  })

  it('picks out an outline on the photo while its row is hovered or focused', async () => {
    setup()
    const list = await runFind()
    const widest = () => dashedOutlines().filter((l) => l.strokeWidth() > 3.5)
    expect(widest()).toHaveLength(0)

    fireEvent.mouseEnter(list.getByRole('checkbox', { name: 'Door 1' }).closest('li')!)
    expect(widest()).toHaveLength(1)
    fireEvent.mouseLeave(list.getByRole('checkbox', { name: 'Door 1' }).closest('li')!)
    expect(widest()).toHaveLength(0)

    fireEvent.focus(list.getByRole('checkbox', { name: 'Window 3' }))
    expect(widest()).toHaveLength(1)
    fireEvent.blur(list.getByRole('checkbox', { name: 'Window 3' }))
    expect(widest()).toHaveLength(0)
  })

  it('adds the ticked parts as outlines in one undo step, and the checklist ticks itself', async () => {
    setup()
    const list = await runFind()
    fireEvent.click(list.getByRole('checkbox', { name: 'Window 2' })) // not this one
    fireEvent.click(list.getByRole('checkbox', { name: /Balcony/ })) // and this one after all
    fireEvent.click(list.getByRole('button', { name: 'Add the ticked parts' }))

    // the card is gone, the button is back, and the work is waiting to be saved
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Parts we found' })).toBeNull())
    expect(screen.getByRole('button', { name: 'Find the parts for me' })).toBeEnabled()
    expect(screen.getByText('Not saved yet')).toBeInTheDocument()
    expect(dashedOutlines()).toHaveLength(0)
    expect(counts('Walls 1, Windows 2, Doors 2, Balconies 1')).toBeInTheDocument()
    expect(screen.getByText('Added 6 parts. Check them on the photo and drag any corner that is off.')).toBeInTheDocument()

    const todo = within(screen.getByRole('region', { name: 'What to do' }))
    expect(todo.getAllByText(/^Done:$/)).toHaveLength(2) // the wall and the windows and doors
    // nothing is selected afterwards
    expect(stage().find('Circle')).toHaveLength(0)

    // one Undo takes them all away
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(counts('Walls 0, Windows 0, Doors 0')).toBeInTheDocument()
    expect(screen.getByText('All changes saved')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled()
  })

  it('saves them like hand-drawn outlines, marked as found by the app', async () => {
    const api = setup({
      'PUT /images/i1/regions': (call) => ({
        body: { project_version: 2, regions: (call.body as { regions: unknown[] }).regions },
      }),
    })
    const list = await runFind()
    fireEvent.click(list.getByRole('button', { name: 'Add the ticked parts' }))
    await screen.findByText('Not saved yet')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.calls.some((c) => c.method === 'PUT')).toBe(true))

    const sent = (api.calls.find((c) => c.method === 'PUT')!.body as {
      regions: { label: string; source: string; points: number[][]; attributes: object; z_order: number }[]
    }).regions
    expect(sent.map((r) => r.label).sort()).toEqual(['door', 'door', 'wall', 'window', 'window', 'window'])
    expect(sent.every((r) => r.source === 'ai' && r.points.length === 4)).toBe(true)
    expect(sent.find((r) => r.label === 'window')!.attributes).toEqual({ treat_as_opening: true })
    // the wall goes first, so the openings are drawn over it
    expect(sent.find((r) => r.label === 'wall')!.z_order).toBeLessThan(Math.min(...sent.filter((r) => r.label !== 'wall').map((r) => r.z_order)))
    expect(await screen.findByText('All changes saved')).toBeInTheDocument()
  })

  it('leaves out a part that is already outlined (same label, boxes overlap by more than half)', async () => {
    setup({}, { regions: [existingRegion()] })
    const list = await runFind()
    fireEvent.click(list.getByRole('button', { name: 'Add the ticked parts' }))
    await screen.findByText('Not saved yet')
    expect(counts('Walls 1, Windows 3, Doors 2')).toBeInTheDocument() // 1 of the 3 windows was there already
    expect(screen.getByText(/1 was already outlined, so we left it out/)).toBeInTheDocument()
  })

  it('adds nothing the second time, and says so', async () => {
    setup()
    const list = await runFind()
    fireEvent.click(list.getByRole('button', { name: 'Add the ticked parts' }))
    await screen.findByText('Not saved yet')

    fireEvent.click(await findButton())
    const again = within(await card())
    fireEvent.click(again.getByRole('button', { name: 'Add the ticked parts' }))
    expect(await screen.findByText('Those parts are already outlined, so nothing new was added.')).toBeInTheDocument()
    expect(counts('Walls 1, Windows 3, Doors 2')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' })) // one step back is the whole first batch
    expect(counts('Walls 0, Windows 0, Doors 0')).toBeInTheDocument()
  })

  it('does not add a part of another kind that happens to sit in the same place', async () => {
    setup({}, { regions: [existingRegion({ label: 'door' })] })
    const list = await runFind()
    fireEvent.click(list.getByRole('button', { name: 'Add the ticked parts' }))
    await screen.findByText('Not saved yet')
    expect(counts('Walls 1, Windows 3, Doors 3')).toBeInTheDocument()
  })

  it('"Not now" puts the suggestions away and adds nothing', async () => {
    setup()
    const list = await runFind()
    fireEvent.click(list.getByRole('button', { name: 'Not now' }))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Parts we found' })).toBeNull())
    expect(dashedOutlines()).toHaveLength(0)
    expect(screen.getByText('All changes saved')).toBeInTheDocument()
    expect(counts('Walls 0, Windows 0, Doors 0')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Find the parts for me' })).toBeEnabled()
  })

  it('cannot add when nothing is ticked', async () => {
    setup()
    const list = await runFind()
    for (const box of list.getAllByRole('checkbox')) if ((box as HTMLInputElement).checked) fireEvent.click(box)
    expect(list.getByRole('button', { name: 'Add the ticked parts' })).toBeDisabled()
  })

  it('ignores clicks on the photo while the suggestions are showing', async () => {
    setup()
    await runFind()
    clickPhoto(400, 400)
    clickPhoto(450, 450)
    expect(screen.getByText('All changes saved')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Parts we found' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Drawing an outline' })).toBeNull()
  })

  it('choosing a part to draw by hand puts the suggestions away', async () => {
    setup()
    await runFind()
    fireEvent.click(
      within(screen.getByRole('group', { name: 'What do you want to outline?' })).getByRole('button', { name: 'Door' }),
    )
    expect(screen.queryByRole('region', { name: 'Parts we found' })).toBeNull()
    expect(screen.getByRole('region', { name: 'Drawing an outline' })).toBeInTheDocument()
    expect(dashedOutlines()).toHaveLength(0)
  })

  it('says so when nothing was found, and leaves the hand tools', async () => {
    setup({ 'POST /images/i1/find-parts': () => ({ body: { parts: [], seconds: 3, engine: 'x' } }) })
    await openStep3()
    fireEvent.click(await findButton())
    expect(await screen.findByText('We could not find any parts in this photo. You can outline them yourself.')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'What do you want to outline?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(await findButton()).toBeEnabled()
  })

  it('says it calmly when finding parts is not available, and tries again on request', async () => {
    let calls = 0
    const api = setup({
      'POST /images/i1/find-parts': () => {
        calls += 1
        return calls === 1
          ? { status: 503, body: { error_code: 'DETECTION_UNAVAILABLE', message: 'down' } }
          : { body: answer }
      },
    })
    await openStep3()
    fireEvent.click(await findButton())
    expect(
      await screen.findByText('Finding parts is not available right now. You can outline them yourself, or try again.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/DETECTION_UNAVAILABLE|down/)).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull() // no toast storm
    expect(screen.getByRole('group', { name: 'What do you want to outline?' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await card()).toBeInTheDocument()
    expect(api.calls.filter((c) => c.path === '/images/i1/find-parts')).toHaveLength(2)
    expect(screen.queryByText(/not available right now. You can outline them yourself/)).toBeNull()
  })

  it('treats any other failure the same way, and a refused photo in its own words', async () => {
    setup({ 'POST /images/i1/find-parts': () => ({ status: 409, body: { error_code: 'IMAGE_REJECTED', message: 'no' } }) })
    await openStep3()
    fireEvent.click(await findButton())
    expect(await screen.findByText(/This photo cannot be used\. Choose another photo/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('does not touch Outline with help', async () => {
    setup()
    await openStep3()
    await findButton()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Outline with help' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Outline with help' }))
    expect(screen.getByRole('region', { name: 'Outline with help' })).toBeInTheDocument()
  })
})

describe('Find the parts card on its own', () => {
  it('is disabled with its reason when it cannot be used', () => {
    render(
      <FindPartsCard
        phase="idle"
        disabledReason="We are still checking this photo. Try again in a moment."
        parts={[]}
        ticked={[]}
        outcome={null}
        failure={null}
        onFind={() => {}}
        onToggle={() => {}}
        onHighlight={() => {}}
        onAdd={() => {}}
        onDismiss={() => {}}
      />,
    )
    const button = screen.getByRole('button', { name: 'Find the parts for me' })
    expect(button).toBeDisabled()
    expect(button).toHaveAccessibleDescription(/still checking this photo/)
  })
})
