import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { image, mockApi, project, user } from '../test/mockApi'
import { renderApp, signIn } from '../test/renderApp'

resetAfterEachTest()

/** Opens the "..." menu of a project card and clicks one of its items. */
function chooseFromMenu(projectName: string, item: string) {
  fireEvent.click(screen.getByRole('button', { name: `More actions for ${projectName}` }))
  fireEvent.click(screen.getByRole('menuitem', { name: item }))
}

describe('Dashboard', () => {
  it('creates a project from the empty state and lists it', async () => {
    signIn(user)
    let projects: ReturnType<typeof project>[] = []
    const { calls } = mockApi({
      'GET /projects': () => ({ body: projects }),
      'POST /projects': (call) => {
        projects = [project({ name: (call.body as { name: string }).name })]
        return { status: 201, body: projects[0] }
      },
    })
    renderApp('/')

    expect(await screen.findByText(/no projects yet/i)).toBeInTheDocument()
    // the three steps are explained
    expect(screen.getByRole('list', { name: 'How it works' })).toHaveTextContent('Pick materials')
    fireEvent.change(screen.getByLabelText('New project name'), { target: { value: ' My villa ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create project' }))

    expect(await screen.findByRole('link', { name: 'My villa' })).toBeInTheDocument()
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ name: 'My villa' })
  })

  it('creates another project from the New project dialog', async () => {
    signIn(user)
    let projects = [project()]
    const { calls } = mockApi({
      'GET /projects': () => ({ body: projects }),
      'POST /projects': (call) => {
        projects = [...projects, project({ id: 'p2', name: (call.body as { name: string }).name })]
        return { status: 201, body: projects[1] }
      },
    })
    renderApp('/')

    const open = await screen.findByRole('button', { name: 'New project' })
    fireEvent.click(open)
    const dialog = screen.getByRole('dialog', { name: 'New project' })
    fireEvent.change(within(dialog).getByLabelText('New project name'), { target: { value: 'Villa 2' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create project' }))

    expect(await screen.findByRole('link', { name: 'Villa 2' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ name: 'Villa 2' })
  })

  it('shows the first photo, the progress and what to do next on the card', async () => {
    signIn(user)
    mockApi({
      'GET /projects': () => ({ body: [project()] }),
      'GET /projects/p1/images': () => ({ body: [image()] }),
      'GET /projects/p1/measurements': () => ({
        body: { project_version: 1, sides: [], totals: {}, warnings: [] },
      }),
      'GET /projects/p1/variants': () => ({ body: [] }),
      'GET /projects/p1/reports': () => ({ body: [] }),
    })
    const { container } = renderApp('/')

    const link = await screen.findByRole('link', { name: 'Our house' })
    expect(link).toHaveAttribute('href', '/projects/p1')
    const bar = await screen.findByRole('progressbar', { name: 'Progress on Our house' })
    await waitFor(() => expect(bar).toHaveAttribute('aria-valuenow', '2'))
    expect(screen.getByText('Photos added')).toBeInTheDocument()
    expect(container.querySelector('img')?.getAttribute('src')).toBe('http://files/thumb.jpg')
  })

  it('renames a project using its current version', async () => {
    signIn(user)
    let current = project({ version: 3 })
    const { calls } = mockApi({
      'GET /projects': () => ({ body: [current] }),
      'PATCH /projects/p1': (call) => {
        current = project({ name: (call.body as { name: string }).name, version: 4 })
        return { body: current }
      },
    })
    renderApp('/')

    await screen.findByRole('link', { name: 'Our house' })
    chooseFromMenu('Our house', 'Rename')
    fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'Renamed' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('link', { name: 'Renamed' })).toBeInTheDocument()
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ version: 3, name: 'Renamed' })
  })

  it('duplicates a project', async () => {
    signIn(user)
    let projects = [project()]
    const { calls } = mockApi({
      'GET /projects': () => ({ body: projects }),
      'POST /projects/p1/duplicate': () => {
        projects = [...projects, project({ id: 'p2', name: 'Our house (copy)' })]
        return { status: 201, body: projects[1] }
      },
    })
    renderApp('/')

    await screen.findByRole('link', { name: 'Our house' })
    chooseFromMenu('Our house', 'Duplicate')
    expect(await screen.findByRole('link', { name: 'Our house (copy)' })).toBeInTheDocument()
    expect(calls.some((c) => c.path === '/projects/p1/duplicate')).toBe(true)
  })

  it('asks before deleting, and keeps the project if you say no', async () => {
    signIn(user)
    let projects = [project()]
    const { calls } = mockApi({
      'GET /projects': () => ({ body: projects }),
      'DELETE /projects/p1': () => {
        projects = []
        return { status: 204 }
      },
    })
    renderApp('/')

    await screen.findByRole('link', { name: 'Our house' })
    chooseFromMenu('Our house', 'Delete')
    const dialog = screen.getByRole('dialog', { name: /delete .our house.\?/i })
    expect(dialog).toHaveTextContent('cannot be undone')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep it' }))
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('link', { name: 'Our house' })).toBeInTheDocument()

    chooseFromMenu('Our house', 'Delete')
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Our house' })).toBeNull())
    expect(calls.some((c) => c.method === 'DELETE')).toBe(true)
  })

  it('says so when the projects cannot be loaded, and tries again', async () => {
    signIn(user)
    let fail = true
    mockApi({
      'GET /projects': () =>
        fail ? { status: 500, body: { error_code: 'HTTP_ERROR', message: 'no' } } : { body: [project()] },
    })
    renderApp('/')

    expect(await screen.findByRole('alert')).toHaveTextContent('Your projects could not be loaded.')
    fail = false
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('link', { name: 'Our house' })).toBeInTheDocument()
  })
})
