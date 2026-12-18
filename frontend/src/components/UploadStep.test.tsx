import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '../api/client'
import { uploadImage } from '../api/images'
import { resetAfterEachTest } from '../test/hooks'
import { image, mockApi, project, user } from '../test/mockApi'
import { renderApp, signIn } from '../test/renderApp'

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
  await screen.findByRole('heading', { name: /how to take a good photo/i })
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
  it('shows the photo guide and an empty state', async () => {
    setup()
    renderApp('/projects/p1')
    await openUploadStep()
    expect(screen.getByText(/stand across the road/i)).toBeInTheDocument()
    expect(await screen.findByText(/no photos yet/i)).toBeInTheDocument()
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

  it('uploads the chosen photo with its side and then lists it', async () => {
    const { setImages } = setup()
    vi.mocked(uploadImage).mockImplementation(async () => {
      setImages([image({ id: 'new', filename: 'house.jpg', status: 'checking' })])
      return { image: image({ id: 'new', status: 'checking' }) as never, job_id: 'j1' }
    })
    renderApp('/projects/p1')
    await openUploadStep()

    fireEvent.change(screen.getByLabelText('Which side of the house is in the photo?'), {
      target: { value: 'left' },
    })
    const file = new File(['x'], 'house.jpg', { type: 'image/jpeg' })
    fireEvent.change(screen.getByLabelText('Choose photos'), { target: { files: [file] } })

    expect(await screen.findByText('Checking…')).toBeInTheDocument()
    expect(uploadImage).toHaveBeenCalledTimes(1)
    const call = vi.mocked(uploadImage).mock.calls[0]
    expect(call[0]).toBe('p1')
    expect(call[2]).toBe('house.jpg')
    expect(call[3]).toBe('left')
  })

  it('shows why a photo was refused, in plain language', async () => {
    setup()
    vi.mocked(uploadImage).mockRejectedValue(
      new ApiError(400, { error_code: 'RESOLUTION_TOO_LOW', message: 'small' }),
    )
    renderApp('/projects/p1')
    await openUploadStep()

    const file = new File(['x'], 'tiny.jpg', { type: 'image/jpeg' })
    fireEvent.change(screen.getByLabelText('Choose photos'), { target: { files: [file] } })

    expect(await screen.findByRole('alert')).toHaveTextContent('The photo is too small.')
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  })

  it('changes the side of a photo', async () => {
    const { calls } = setup([image({ id: 'a' })], {
      'PATCH /images/a': (call) => ({ body: image({ id: 'a', side: (call.body as { side: string }).side }) }),
    })
    renderApp('/projects/p1')
    await openUploadStep()

    fireEvent.change(await screen.findByLabelText(/side of the house for house\.jpg/i), {
      target: { value: 'left' },
    })
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true))
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ side: 'left' })
  })

  it('removes a photo and asks for a new check', async () => {
    const { calls } = setup(
      [image({ id: 'a', status: 'check_pending', check: { pending_reason: 'AI_DISABLED' } })],
      {
        'DELETE /images/a': () => ({ status: 204 }),
        'POST /images/a/recheck': () => ({ status: 202, body: { image: image({ id: 'a' }), job_id: 'j' } }),
      },
    )
    renderApp('/projects/p1')
    await openUploadStep()

    fireEvent.click(await screen.findByRole('button', { name: 'Check again' }))
    await waitFor(() => expect(calls.some((c) => c.path === '/images/a/recheck')).toBe(true))
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true))
  })
})
