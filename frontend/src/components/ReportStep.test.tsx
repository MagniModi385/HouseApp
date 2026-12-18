import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { mockApi, project, user, type Handler } from '../test/mockApi'
import { renderApp, signIn } from '../test/renderApp'

resetAfterEachTest()

const report = (over: Record<string, unknown> = {}) => ({
  id: 'rp1',
  variant_id: 'v1',
  variant_name: 'Design 1',
  job_id: 'j1',
  status: 'succeeded',
  size_bytes: 2_400_000,
  error_code: null,
  created_at: '2026-12-18T10:00:00Z',
  ...over,
})

const variants = [{ id: 'v1', project_id: 'p1', name: 'Design 1', copied_from_id: null, assignment_count: 1 }]

function setup(extra: Record<string, Handler> = {}) {
  signIn(user)
  return mockApi({
    'GET /projects/p1': () => ({ body: project() }),
    'GET /projects/p1/variants': () => ({ body: variants }),
    'GET /projects/p1/reports': () => ({ body: [report()] }),
    ...extra,
  })
}

async function open() {
  renderApp('/projects/p1')
  fireEvent.click(await screen.findByRole('button', { name: /8\. Report/ }))
  return screen.findByRole('region', { name: 'Report' })
}

describe('Report', () => {
  it('lists earlier reports with their size', async () => {
    setup()
    await open()
    const list = await screen.findByRole('region', { name: 'Earlier reports' })
    expect(within(list).getByText('Design 1')).toBeInTheDocument()
    expect(within(list).getByText(/2\.4 MB/)).toBeInTheDocument()
  })

  it('opens the PDF through a fresh link', async () => {
    const opened = vi.spyOn(window, 'open').mockReturnValue(null)
    setup({ 'GET /reports/rp1/download': () => ({ body: { url: 'http://files/report.pdf', filename: 'r.pdf' } }) })
    await open()
    fireEvent.click(await screen.findByRole('button', { name: /Download the report for Design 1/ }))
    await waitFor(() => expect(opened).toHaveBeenCalledWith('http://files/report.pdf', '_blank', 'noopener'))
    opened.mockRestore()
  })

  it('starts a report and shows its progress', async () => {
    let made = false
    const api = setup({
      'GET /projects/p1/reports': () => ({ body: made ? [report({ id: 'rp2', status: 'queued', size_bytes: null }), report()] : [report()] }),
      'POST /variants/v1/report': () => {
        made = true
        return { status: 202, body: report({ id: 'rp2', status: 'queued', size_bytes: null }) }
      },
    })
    await open()
    fireEvent.click(await screen.findByRole('button', { name: 'Make a report' }))
    await waitFor(() => expect(api.calls.some((c) => c.method === 'POST')).toBe(true))
    expect(await screen.findByRole('status')).toHaveTextContent('Making the report')
    expect(screen.getByRole('button', { name: 'Make a report' })).toBeDisabled()
  })

  it('says when a report could not be made', async () => {
    setup({ 'GET /projects/p1/reports': () => ({ body: [report({ status: 'failed', size_bytes: null, error_code: 'REPORT_FAILED' })] }) })
    await open()
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be made')
  })

  it('says so when there are no reports, and when there is no design', async () => {
    setup({ 'GET /projects/p1/reports': () => ({ body: [] }) })
    await open()
    expect(await screen.findByText('No reports yet.')).toBeInTheDocument()
  })

  it('asks for a design first when there is none', async () => {
    setup({ 'GET /projects/p1/variants': () => ({ body: [] }) })
    renderApp('/projects/p1')
    fireEvent.click(await screen.findByRole('button', { name: /8\. Report/ }))
    expect(await screen.findByText(/Make a design and choose materials in step 5 first/)).toBeInTheDocument()
  })
})
