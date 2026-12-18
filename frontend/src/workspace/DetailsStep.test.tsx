import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { mockApi, project, user } from '../test/mockApi'
import { renderApp, signIn } from '../test/renderApp'

resetAfterEachTest()

describe('Details: climate', () => {
  it('starts as not chosen, explains the choice, and saves it with the other details', async () => {
    signIn(user)
    const api = mockApi({
      'GET /projects/p1': () => ({ body: project() }),
      'PATCH /projects/p1': () => ({ body: project({ version: 2, climate: 'coastal' }) }),
    })
    renderApp('/projects/p1')
    const select = await screen.findByLabelText('Climate')
    expect(select).toHaveValue('none')
    expect(screen.getByText(/the material advice is sharper when it knows/)).toBeInTheDocument()

    fireEvent.change(select, { target: { value: 'coastal' } })
    expect(screen.getByText('Salty air, damp and strong sun.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(api.calls.some((c) => c.method === 'PATCH')).toBe(true))
    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({
      version: 1,
      name: 'Our house',
      storeys: 1,
      surface_condition: 'painted_good',
      display_units: 'imperial',
      climate: 'coastal',
    })
    expect(await screen.findByRole('status')).toHaveTextContent('Saved')
    expect(screen.getByLabelText('Climate')).toHaveValue('coastal')
  })

  it('shows the climate the project has and offers the four climates', async () => {
    signIn(user)
    mockApi({ 'GET /projects/p1': () => ({ body: project({ climate: 'heavy_rain' }) }) })
    renderApp('/projects/p1')
    const select = await screen.findByLabelText('Climate')
    expect(select).toHaveValue('heavy_rain')
    expect([...(select as HTMLSelectElement).options].map((o) => o.textContent)).toEqual([
      'Not chosen',
      'Near the sea',
      'Heavy rain',
      'Hot and dry',
      'Cold',
    ])
  })
})
