import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { mockApi, project, user } from '../test/mockApi'
import { renderApp, signIn } from '../test/renderApp'

resetAfterEachTest()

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
})
