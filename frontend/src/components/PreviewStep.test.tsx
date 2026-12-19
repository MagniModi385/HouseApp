import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { mockApi, project, user, type Handler } from '../test/mockApi'
import { renderApp, signIn } from '../test/renderApp'

resetAfterEachTest()

const render = (over: Record<string, unknown> = {}) => ({
  id: 'r1',
  variant_id: 'v1',
  image_id: 'i1',
  job_id: 'j1',
  light: 'left',
  status: 'succeeded',
  url: 'http://files/after.jpg',
  stale: false,
  warnings: [],
  error_code: null,
  seconds: 0.4,
  ...over,
})

const photo = (over: Record<string, unknown> = {}) => ({
  image_id: 'i1',
  filename: 'house.jpg',
  side: 'front',
  original_url: 'http://files/before.jpg',
  has_materials: true,
  render: render(),
  ...over,
})

const variants = [
  { id: 'v1', project_id: 'p1', name: 'Design 1', copied_from_id: null, assignment_count: 1 },
  { id: 'v2', project_id: 'p1', name: 'Design 2', copied_from_id: null, assignment_count: 0 },
]

function setup(extra: Record<string, Handler> = {}) {
  signIn(user)
  return mockApi({
    'GET /projects/p1': () => ({ body: project() }),
    'GET /projects/p1/variants': () => ({ body: variants }),
    'GET /variants/v1/renders?light=left': () => ({ body: [photo()] }),
    ...extra,
  })
}

async function open() {
  renderApp('/projects/p1')
  fireEvent.click(await screen.findByRole('button', { name: /6\. Preview/ }))
  return screen.findByRole('region', { name: 'Preview' })
}

describe('Preview', () => {
  it('shows the photo and the preview with a slider', async () => {
    setup()
    await open()
    const article = await screen.findByRole('article', { name: 'Front' })
    expect(within(article).getByAltText('Preview')).toHaveAttribute('src', 'http://files/after.jpg')
    expect(within(article).getByAltText('Your photo')).toHaveAttribute('src', 'http://files/before.jpg')
    expect(within(article).getByLabelText('Compare your photo and the preview')).toBeInTheDocument()
    expect(within(article).queryByText('Out of date')).not.toBeInTheDocument()
  })

  it('can show the two side by side', async () => {
    setup()
    await open()
    await screen.findByRole('article', { name: 'Front' })
    expect(screen.getByRole('radio', { name: 'Slide' })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: 'Side by side' }))
    expect(screen.queryByLabelText('Compare your photo and the preview')).not.toBeInTheDocument()
    expect(screen.getByText('Your photo', { selector: 'figcaption' })).toBeInTheDocument()
    expect(screen.getByText('Preview', { selector: 'figcaption' })).toBeInTheDocument()
  })

  it('says a preview is out of date and offers to update it', async () => {
    const api = setup({
      'GET /variants/v1/renders?light=left': () => ({ body: [photo({ render: render({ stale: true }) })] }),
      'POST /variants/v1/renders': () => ({ status: 202, body: [photo({ render: render({ id: 'r2', status: 'queued', url: null }) })] }),
    })
    await open()
    expect(await screen.findByText('Out of date')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Update preview' }))
    await waitFor(() => expect(api.calls.some((c) => c.method === 'POST')).toBe(true))
    expect(api.calls.find((c) => c.method === 'POST')?.body).toEqual({ light: 'left' })
    expect(await screen.findByRole('status')).toHaveTextContent('Making the preview')
  })

  it('asks for the other light', async () => {
    const api = setup({
      'GET /variants/v1/renders?light=right': () => ({ body: [photo({ render: null })] }),
      'POST /variants/v1/renders': () => ({ status: 202, body: [photo({ render: render({ light: 'right', status: 'queued', url: null }) })] }),
    })
    await open()
    await screen.findByRole('article', { name: 'Front' })
    expect(within(screen.getByLabelText('Light comes from')).getByRole('radio', { name: 'The left' })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: 'The right' }))
    const make = screen.getByRole('button', { name: 'Make preview' })
    await waitFor(() => expect(make).toBeEnabled()) // the right-hand light has no picture yet
    fireEvent.click(make)
    await waitFor(() => expect(api.calls.find((c) => c.method === 'POST')?.body).toEqual({ light: 'right' }))
  })

  it('tells the user to choose a material first when a photo has none', async () => {
    setup({ 'GET /variants/v1/renders?light=left': () => ({ body: [photo({ has_materials: false, render: null })] }) })
    await open()
    expect(await screen.findByText(/Choose a material for a part of this photo/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Make preview' })).toBeDisabled()
  })

  it('reports a failed preview and a missing scale', async () => {
    setup({
      'GET /variants/v1/renders?light=left': () => ({
        body: [
          photo({ render: render({ status: 'failed', url: null, error_code: 'RENDER_FAILED' }) }),
          photo({ image_id: 'i2', side: 'left', render: render({ id: 'r9', image_id: 'i2', warnings: [{ code: 'REGION_NOT_RENDERED' }] }) }),
        ],
      }),
    })
    await open()
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be made')
    expect(screen.getByText(/has no scale yet, so it is not shown in the preview/)).toBeInTheDocument()
  })

  it('lets you pick which of several photos is shown big, and says how each one is doing', async () => {
    setup({
      'GET /variants/v1/renders?light=left': () => ({
        body: [
          photo(),
          photo({ image_id: 'i2', side: 'left', original_url: 'http://files/before2.jpg', render: render({ id: 'r2', image_id: 'i2', stale: true, url: 'http://files/after2.jpg' }) }),
          photo({ image_id: 'i3', side: 'rear', has_materials: false, render: null }),
        ],
      }),
    })
    await open()
    expect(await screen.findByRole('article', { name: 'Front' })).toBeInTheDocument()
    const photos = screen.getByRole('region', { name: 'Photos' })
    expect(within(photos).getByRole('button', { name: /Front/ })).toHaveAttribute('aria-pressed', 'true')
    expect(within(photos).getByText('Ready')).toBeInTheDocument()
    expect(within(photos).getByText('Needs updating')).toBeInTheDocument()
    expect(within(photos).getByText('No materials yet')).toBeInTheDocument()

    fireEvent.click(within(photos).getByRole('button', { name: /Left side/ }))
    const second = await screen.findByRole('article', { name: 'Left side' })
    expect(within(second).getByAltText('Preview')).toHaveAttribute('src', 'http://files/after2.jpg')
    expect(screen.queryByRole('article', { name: 'Front' })).not.toBeInTheDocument()
    expect(within(second).getByText('Out of date')).toBeInTheDocument()
  })

  it('shows one photo without the list of photos', async () => {
    setup()
    await open()
    await screen.findByRole('article', { name: 'Front' })
    expect(screen.queryByRole('region', { name: 'Photos' })).not.toBeInTheDocument()
  })

  it('keeps the photo on screen and sends the person to step 5 when it has no material', async () => {
    setup({ 'GET /variants/v1/renders?light=left': () => ({ body: [photo({ has_materials: false, render: null })] }) })
    await open()
    const article = await screen.findByRole('article', { name: 'Front' })
    expect(within(article).getByAltText('Your photo')).toHaveAttribute('src', 'http://files/before.jpg')
    fireEvent.click(within(article).getByRole('button', { name: /Go to step 5/ }))
    expect(await screen.findByText('Step 5 of 8')).toBeInTheDocument()
  })

  it('switches design', async () => {
    const api = setup({ 'GET /variants/v2/renders?light=left': () => ({ body: [photo({ has_materials: false, render: null })] }) })
    await open()
    await screen.findByRole('article', { name: 'Front' })
    fireEvent.change(within(screen.getByRole('region', { name: 'Preview' })).getByLabelText('Design in use'), { target: { value: 'v2' } })
    await waitFor(() => expect(api.calls.some((c) => c.path.startsWith('/variants/v2/renders'))).toBe(true))
  })

  it('does not open before a design has materials, and says which step to finish', async () => {
    setup({ 'GET /projects/p1/variants': () => ({ body: [] }) })
    renderApp('/projects/p1')
    const step = await screen.findByRole('button', { name: /6\. Preview, locked: Finish step 5 first/ })
    expect(step).toBeDisabled()
  })
})
