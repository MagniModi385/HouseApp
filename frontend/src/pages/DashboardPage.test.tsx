import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { mockApi, project, user } from '../test/mockApi'
import { renderApp, signIn } from '../test/renderApp'

resetAfterEachTest()

describe('Dashboard', () => {
  it('creates a project and lists it', async () => {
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
    fireEvent.change(screen.getByLabelText('New project name'), { target: { value: ' My villa ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create project' }))

    expect(await screen.findByRole('link', { name: 'My villa' })).toBeInTheDocument()
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ name: 'My villa' })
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

    fireEvent.click(await screen.findByRole('button', { name: 'Rename' }))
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

    fireEvent.click(await screen.findByRole('button', { name: 'Duplicate' }))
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

    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }))
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false)
    expect(screen.getByRole('link', { name: 'Our house' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Our house' })).toBeNull())
    expect(calls.some((c) => c.method === 'DELETE')).toBe(true)
  })
})
