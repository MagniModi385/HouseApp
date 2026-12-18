import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { mockApi, user } from '../test/mockApi'
import { renderApp, signIn } from '../test/renderApp'

const values = {
  ai_daily_budget_usd: 5,
  ai_user_daily_quota: 50,
  ai_max_concurrent_per_user: 2,
  ai_enabled: true,
  reject_other_buildings: true,
}

resetAfterEachTest()

describe('Settings page', () => {
  it('is for administrators only', () => {
    signIn(user)
    mockApi({})
    renderApp('/settings')
    expect(screen.getByRole('heading', { name: /administrators only/i })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Settings' })).toBeNull()
  })

  it('lets an admin change the AI limits', async () => {
    signIn({ ...user, is_admin: true })
    const { calls } = mockApi({
      'GET /admin/settings': () => ({ body: { values, defaults: values, saved: [] } }),
      'PUT /admin/settings': (call) => ({
        body: {
          values: { ...values, ...(call.body as object) },
          defaults: values,
          saved: Object.keys(call.body as object),
        },
      }),
    })
    renderApp('/settings')

    const budget = await screen.findByLabelText(/daily ai budget/i)
    fireEvent.change(budget, { target: { value: '12.5' } })
    fireEvent.click(screen.getByLabelText(/ai features are switched on/i))
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Saved')
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
      ai_daily_budget_usd: 12.5,
      ai_user_daily_quota: 50,
      ai_max_concurrent_per_user: 2,
      ai_enabled: false,
      reject_other_buildings: true,
    })
  })

  it('lets an admin allow buildings the check cannot name', async () => {
    signIn({ ...user, is_admin: true })
    const { calls } = mockApi({
      'GET /admin/settings': () => ({ body: { values, defaults: values, saved: [] } }),
      'PUT /admin/settings': (call) => ({
        body: { values: { ...values, ...(call.body as object) }, defaults: values, saved: [] },
      }),
    })
    renderApp('/settings')
    fireEvent.click(await screen.findByLabelText(/refuse buildings the check cannot call a house/i))
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Saved')
    const sent = calls.find((c) => c.method === 'PUT')?.body as Record<string, unknown> | undefined
    expect(sent?.reject_other_buildings).toBe(false)
  })
})
