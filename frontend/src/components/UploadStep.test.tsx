import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '../api/client'
import { uploadImage } from '../api/images'
import { resetAfterEachTest } from '../test/hooks'
import { image, mockApi, project, user } from '../test/mockApi'
import { renderApp, signIn } from '../test/renderApp'
import { UploadStep } from './UploadStep'

vi.mock('../api/images', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/images')>()
  return { ...actual, uploadImage: vi.fn() }
})

resetAfterEachTest()

beforeEach(() => {
  vi.mocked(uploadImage).mockReset()
})

async function openUploadStep() {
  fireEvent.click(await screen.findByRole('button', { name: /2\. Upload photos/ }))
  await screen.findByRole('heading', { name: /what makes a good photo/i })
}

function setup(images: unknown[] = [], extra: Parameters<typeof mockApi>[0] = {}) {
  signIn(user)
  let current = images
  const api = mockApi({
    'GET /projects/p1': () => ({ body: project() }),
    'GET /projects/p1/images': () => ({ body: current }),
    ...extra,
  })
  return { ...api, setImages: (next: unknown[]) => (current = next) }
}

describe('Upload step', () => {
  it('shows the photo tips, the drop zone and an empty state', async () => {
    setup()
    renderApp('/projects/p1')
    await openUploadStep()
    expect(screen.getByText(/stand straight on/i)).toBeInTheDocument()
    expect(screen.getByText(/drag photos here/i)).toBeInTheDocument()
    expect(await screen.findByText(/no photos yet/i)).toBeInTheDocument()
  })

  it('shows the shape of the photo cards while the photos load', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <UploadStep projectId="p1" />
      </QueryClientProvider>,
    )
    expect(screen.getByLabelText('Loading your photos')).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByText(/no photos yet/i)).toBeNull()
  })

  it('explains each photo in plain language', async () => {
    setup([
      image({ id: 'a', filename: 'good.jpg' }),
      image({
        id: 'b',
        filename: 'sketch.jpg',
        status: 'rejected',
        check: { warnings: [], rejections: ['NOT_EXTERIOR'] },
      }),
      image({
        id: 'c',
        filename: 'dim.jpg',
        status: 'accepted_with_warnings',
        side: 'left',
        check: { warnings: ['TOO_DARK'], rejections: [] },
      }),
      image({
        id: 'd',
        filename: 'later.jpg',
        status: 'check_pending',
        side: 'rear',
        check: { warnings: [], rejections: [], pending_reason: 'PROVIDER_UNAVAILABLE' },
      }),
    ])
    renderApp('/projects/p1')
    await openUploadStep()

    const photos = await screen.findByRole('list', { name: 'Photos' })
    expect(within(photos).getByText('Looks good')).toBeInTheDocument()
    expect(within(photos).getByText("Can't be used")).toBeInTheDocument()
    expect(within(photos).getByText(/use a photo of the outside of the house/i)).toBeInTheDocument()
    expect(within(photos).getByText('Usable, with notes')).toBeInTheDocument()
    expect(within(photos).getByText(/the photo is too dark/i)).toBeInTheDocument()
    // the advice that goes with a reason
    expect(within(photos).getByText(/daylight, with the sun behind you/i)).toBeInTheDocument()
    expect(within(photos).getByText('Automatic check delayed')).toBeInTheDocument()
    expect(within(photos).getByText(/check service is not available/i)).toBeInTheDocument()
    expect(within(photos).getByRole('button', { name: 'Check again' })).toBeInTheDocument()
  })

  it('says which sides of the house still have no photo', async () => {
    setup([image({ side: 'front' }), image({ id: 'b', side: 'rear' })])
    renderApp('/projects/p1')
    await openUploadStep()
    expect(await screen.findByText(/no photo yet for: left side, right side/i)).toBeInTheDocument()
  })

  it('says so when every side has a photo', async () => {
    setup([
      image({ id: 'a', side: 'front' }),
      image({ id: 'b', side: 'left' }),
      image({ id: 'c', side: 'right' }),
      image({ id: 'd', side: 'rear' }),
    ])
    renderApp('/projects/p1')
    await openUploadStep()
    expect(await screen.findByText('Every side has a photo.')).toBeInTheDocument()
  })

  it('marks a photo whose side is not set', async () => {
    setup([image({ side: null })])
    renderApp('/projects/p1')
    await openUploadStep()
    expect(await screen.findByText('Side not set')).toBeInTheDocument()
  })

  it('uploads the chosen photo with its side and then lists it', async () => {
    const { setImages } = setup()
    vi.mocked(uploadImage).mockImplementation(async () => {
      setImages([image({ id: 'new', filename: 'house.jpg', status: 'checking' })])
      return { image: image({ id: 'new', status: 'checking' }) as never, job_id: 'j1' }
    })
    renderApp('/projects/p1')
    await openUploadStep()

    fireEvent.click(screen.getByRole('radio', { name: 'Left' }))
    const file = new File(['x'], 'house.jpg', { type: 'image/jpeg' })
    fireEvent.change(screen.getByLabelText('Choose photos'), { target: { files: [file] } })

    expect(await screen.findByText('Checking…')).toBeInTheDocument()
    expect(uploadImage).toHaveBeenCalledTimes(1)
    const call = vi.mocked(uploadImage).mock.calls[0]
    expect(call[0]).toBe('p1')
    expect(call[2]).toBe('house.jpg')
    expect(call[3]).toBe('left')
  })

  it('takes photos dropped on the drop zone, several at once', async () => {
    setup()
    vi.mocked(uploadImage).mockImplementation(() => new Promise(() => {}))
    renderApp('/projects/p1')
    await openUploadStep()

    const zone = screen.getByText(/drag photos here/i).parentElement!
    const files = [
      new File(['x'], 'one.jpg', { type: 'image/jpeg' }),
      new File(['y'], 'two.jpg', { type: 'image/jpeg' }),
    ]
    fireEvent.dragOver(zone)
    expect(screen.getByText('Drop the photos here')).toBeInTheDocument()
    fireEvent.drop(zone, { dataTransfer: { files } })

    await waitFor(() => expect(uploadImage).toHaveBeenCalled())
    expect(vi.mocked(uploadImage).mock.calls[0][2]).toBe('one.jpg')
    expect(screen.queryByText('Drop the photos here')).toBeNull()
  })

  it('shows how far an upload has got', async () => {
    setup()
    vi.mocked(uploadImage).mockImplementation(async (_p, _f, _n, _s, onProgress) => {
      onProgress?.(0.4)
      return new Promise(() => {})
    })
    renderApp('/projects/p1')
    await openUploadStep()

    const file = new File(['x'], 'slow.jpg', { type: 'image/jpeg' })
    fireEvent.change(screen.getByLabelText('Choose photos'), { target: { files: [file] } })

    const bar = await screen.findByRole('progressbar', { name: 'Uploading slow.jpg' })
    await waitFor(() => expect(bar).toHaveAttribute('aria-valuenow', '40'))
    expect(screen.getByText('Uploading… 40%')).toBeInTheDocument()
  })

  it('shows why a photo was refused, in plain language', async () => {
    setup()
    vi.mocked(uploadImage).mockRejectedValue(
      new ApiError(400, {
        error_code: 'RESOLUTION_TOO_LOW',
        message: 'small',
        details: { width: 600, height: 400, min_long_side: 640, min_short_side: 480 },
      }),
    )
    renderApp('/projects/p1')
    await openUploadStep()

    const file = new File(['x'], 'tiny.jpg', { type: 'image/jpeg' })
    fireEvent.change(screen.getByLabelText('Choose photos'), { target: { files: [file] } })

    expect(await screen.findByRole('alert')).toHaveTextContent('The photo is only 600 × 400 pixels.')
    expect(screen.getByRole('alert')).toHaveTextContent('The smallest we can use is 640 × 480.')
    expect(screen.getByRole('alert')).toHaveTextContent('WhatsApp')
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  })

  it('changes the side of a photo', async () => {
    const { calls } = setup([image({ id: 'a' })], {
      'PATCH /images/a': (call) => ({ body: image({ id: 'a', side: (call.body as { side: string }).side }) }),
    })
    renderApp('/projects/p1')
    await openUploadStep()

    const group = await screen.findByRole('radiogroup', { name: /side of the house for house\.jpg/i })
    expect(within(group).getByRole('radio', { name: 'Front' })).toBeChecked()
    fireEvent.click(within(group).getByRole('radio', { name: 'Left' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true))
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ side: 'left' })
  })

  it('asks for a new check', async () => {
    const { calls } = setup(
      [image({ id: 'a', status: 'check_pending', check: { pending_reason: 'AI_DISABLED' } })],
      { 'POST /images/a/recheck': () => ({ status: 202, body: { image: image({ id: 'a' }), job_id: 'j' } }) },
    )
    renderApp('/projects/p1')
    await openUploadStep()

    fireEvent.click(await screen.findByRole('button', { name: 'Check again' }))
    await waitFor(() => expect(calls.some((c) => c.path === '/images/a/recheck')).toBe(true))
  })

  it('asks before it removes a photo, and says what is lost', async () => {
    const { calls } = setup([image({ id: 'a' })], { 'DELETE /images/a': () => ({ status: 204 }) })
    renderApp('/projects/p1')
    await openUploadStep()

    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }))
    const dialog = await screen.findByRole('dialog', { name: 'Remove this photo?' })
    expect(within(dialog).getByText(/house\.jpg will be taken out of the project/i)).toBeInTheDocument()
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false)

    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep it' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove photo' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})
