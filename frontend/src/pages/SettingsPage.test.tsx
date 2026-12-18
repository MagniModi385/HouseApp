import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { mockApi, user, type Handler } from '../test/mockApi'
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

  const admin = { ...user, is_admin: true }
  const settingsApi = (extra: Record<string, Handler> = {}) =>
    mockApi({
      'GET /admin/settings': () => ({ body: { values, defaults: { ...values, ai_daily_budget_usd: 8 }, saved: [] } }),
      'PUT /admin/settings': (call) => ({ body: { values: { ...values, ...(call.body as object) }, defaults: values, saved: [] } }),
      ...extra,
    })

  it('groups the settings in cards, each setting with its default as helper text', async () => {
    signIn(admin)
    settingsApi()
    renderApp('/settings')
    const ai = (await screen.findByRole('heading', { name: 'AI checks' })).closest('div.rounded-card') as HTMLElement
    expect(within(ai).getByLabelText(/daily ai budget/i)).toHaveValue(5)
    expect(within(ai).getByLabelText(/ai calls per user per day/i)).toHaveValue(50)
    expect(within(ai).getByLabelText(/jobs one user can run at the same time/i)).toHaveValue(2)
    expect(within(ai).getByRole('switch', { name: /ai features are switched on/i })).toBeChecked()
    expect(within(ai).getByText(/Default 8\. AI checks stop at this limit/)).toBeInTheDocument()
    const rules = screen.getByRole('heading', { name: 'Photo rules' }).closest('div.rounded-card') as HTMLElement
    expect(within(rules).getByRole('switch', { name: /refuse buildings the check cannot call a house/i })).toBeChecked()
  })

  it('keeps Save settings switched off until something changes', async () => {
    signIn(admin)
    settingsApi()
    renderApp('/settings')
    const save = await screen.findByRole('button', { name: 'Save settings' })
    expect(save).toBeDisabled()
    expect(screen.getByText('No changes to save.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/ai calls per user per day/i), { target: { value: '60' } })
    expect(save).toBeEnabled()
    expect(screen.getByText('Not saved yet')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/ai calls per user per day/i), { target: { value: '50' } })
    expect(save).toBeDisabled() // back to what is saved
  })

  it('refuses a limit that is not a number, and says what is wrong', async () => {
    signIn(admin)
    const { calls } = settingsApi()
    renderApp('/settings')
    fireEvent.change(await screen.findByLabelText(/daily ai budget/i), { target: { value: '-3' } })
    expect(screen.getByText('Enter a number that is 0 or more.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/ai calls per user per day/i), { target: { value: '2.5' } })
    expect(screen.getByText('Enter a whole number.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }))
    expect(calls.some((c) => c.method === 'PUT')).toBe(false)
  })

  it('takes the Saved message away when the settings are changed again', async () => {
    signIn(admin)
    settingsApi()
    renderApp('/settings')
    fireEvent.click(await screen.findByLabelText(/ai features are switched on/i))
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Saved. Changes apply within 30 seconds.')
    fireEvent.click(screen.getByLabelText(/ai features are switched on/i))
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByText('Not saved yet')).toBeInTheDocument()
  })

  it('says so when saving fails, and keeps what was typed', async () => {
    signIn(admin)
    settingsApi({ 'PUT /admin/settings': () => ({ status: 403, body: { error_code: 'ADMIN_REQUIRED', message: 'x' } }) })
    renderApp('/settings')
    fireEvent.change(await screen.findByLabelText(/daily ai budget/i), { target: { value: '9' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('The settings could not be saved')
    expect(alert).toHaveTextContent('Only an administrator can change this.')
    expect(screen.getByLabelText(/daily ai budget/i)).toHaveValue(9)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('says so, with a way to try again, when the settings cannot be loaded', async () => {
    signIn(admin)
    let fail = true
    settingsApi({
      'GET /admin/settings': () => (fail ? { status: 500, body: { error_code: 'INTERNAL_ERROR', message: 'x' } } : { body: { values, defaults: values, saved: [] } }),
    })
    renderApp('/settings')
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('The settings could not be loaded')
    fail = false
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'AI checks' })).toBeInTheDocument()
  })
})
