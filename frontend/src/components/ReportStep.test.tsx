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
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('could not be made')
    expect(alert).toHaveTextContent('The PDF could not be built.')
    expect(screen.getByText('Could not be made')).toBeInTheDocument() // the same, in the list
    expect(screen.queryByRole('button', { name: /^Download the report/ })).toBeNull()
  })

  it('says so when there are no reports, and when there is no design', async () => {
    setup({ 'GET /projects/p1/reports': () => ({ body: [] }) })
    await open()
    expect(await screen.findByText('No reports yet')).toBeInTheDocument()
  })

  it('lists what the PDF holds, so nobody has to make one to find out', async () => {
    setup()
    await open()
    const contents = (await screen.findByRole('heading', { name: 'What is in the report' })).closest('div.rounded-card') as HTMLElement
    for (const item of [
      'Photos and the preview',
      'Numbered parts and materials',
      'Notes on your choices',
      'Measurements',
      'What to buy',
      'Cost',
      'Rates used',
      'Assumptions and limits',
      'A blank page for the contractor',
    ]) {
      expect(within(contents).getByText(item)).toBeInTheDocument()
    }
  })

  it('says that a new report never replaces an old one', async () => {
    setup()
    await open()
    expect(await screen.findByText(/never replaces an old one/)).toBeInTheDocument()
  })

  it('shows the state of every report in the list', async () => {
    setup({
      'GET /projects/p1/reports': () => ({
        body: [
          report({ id: 'rp3', status: 'running', size_bytes: null, created_at: '2026-12-18T12:00:00Z' }),
          report({ id: 'rp2', status: 'queued', size_bytes: null, created_at: '2026-12-18T11:00:00Z' }),
          report(),
        ],
      }),
    })
    await open()
    const list = await screen.findByRole('region', { name: 'Earlier reports' })
    expect(within(list).getByText('Ready')).toBeInTheDocument()
    expect(within(list).getByText('Making it')).toBeInTheDocument()
    expect(within(list).getByText('Waiting to start')).toBeInTheDocument()
    expect(within(list).getAllByRole('button', { name: /^Download the report/ })).toHaveLength(1) // only the finished one
    expect(screen.getAllByRole('status')).toHaveLength(1) // one progress message, not one per row
  })

  it('shows the newest report first', async () => {
    setup({
      'GET /projects/p1/reports': () => ({
        body: [
          report({ id: 'old', created_at: '2026-12-10T10:00:00Z', size_bytes: 1_000_000 }),
          report({ id: 'new', created_at: '2026-12-18T10:00:00Z', size_bytes: 3_000_000 }),
        ],
      }),
    })
    await open()
    const list = await screen.findByRole('region', { name: 'Earlier reports' })
    const rows = within(list).getAllByRole('row').slice(1)
    expect(rows[0]).toHaveTextContent('3.0 MB')
    expect(rows[1]).toHaveTextContent('1.0 MB')
  })

  it('does not warn about an old failure when a newer report worked', async () => {
    setup({
      'GET /projects/p1/reports': () => ({
        body: [
          report({ id: 'bad', status: 'failed', size_bytes: null, error_code: 'REPORT_FAILED', created_at: '2026-12-10T10:00:00Z' }),
          report({ id: 'good', created_at: '2026-12-18T10:00:00Z' }),
        ],
      }),
    })
    await open()
    await screen.findByRole('region', { name: 'Earlier reports' })
    expect(await screen.findByText('Could not be made')).toBeInTheDocument() // the old row says so
    expect(screen.queryByRole('alert')).toBeNull() // but nothing needs doing
  })

  it('says what will be refreshed before the report is made', async () => {
    setup({
      'GET /variants/v1/estimate': () => ({
        body: { id: 'e1', variant_id: 'v1', variant_name: 'Design 1', created_at: '2026-12-18T10:00:00Z', stale: true, currency: 'INR', lines: [], assumptions: [], warnings: [], totals: {} },
      }),
    })
    await open()
    const card = (await screen.findByText('Before it is made')).parentElement as HTMLElement
    expect(await within(card).findByText('Will be refreshed')).toBeInTheDocument()
  })

  it('says so when the report could not be started', async () => {
    setup({ 'POST /variants/v1/report': () => ({ status: 429, body: { error_code: 'TOO_MANY_OPEN_JOBS', message: 'x' } }) })
    await open()
    fireEvent.click(await screen.findByRole('button', { name: 'Make a report' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('The report could not be started')
    expect(alert).toHaveTextContent('Too many previews or reports are being made.')
    expect(screen.getByRole('button', { name: 'Make a report' })).toBeEnabled()
  })

  it('says so, with a way to try again, when the list of reports cannot be loaded', async () => {
    let fail = true
    setup({
      'GET /projects/p1/reports': () => (fail ? { status: 500, body: { error_code: 'INTERNAL_ERROR', message: 'x' } } : { body: [report()] }),
    })
    await open()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Your reports could not be loaded')
    fail = false
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('2.4 MB', { exact: false })).toBeInTheDocument()
  })

  it('makes the report for the design chosen in the header', async () => {
    const api = setup({
      'GET /projects/p1/variants': () => ({ body: [...variants, { id: 'v2', project_id: 'p1', name: 'Stone', copied_from_id: null, assignment_count: 1 }] }),
      'POST /variants/v2/report': () => ({ status: 202, body: report({ id: 'rp9', variant_id: 'v2', variant_name: 'Stone', status: 'queued', size_bytes: null }) }),
    })
    renderApp('/projects/p1?design=v2')
    fireEvent.click(await screen.findByRole('button', { name: /8\. Report/ }))
    expect(await screen.findByRole('heading', { name: 'Report for Stone' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Make a report' }))
    await waitFor(() => expect(api.calls.some((c) => c.method === 'POST' && c.path === '/variants/v2/report')).toBe(true))
  })

  it('asks for a design first when there is none', async () => {
    setup({ 'GET /projects/p1/variants': () => ({ body: [] }) })
    renderApp('/projects/p1')
    fireEvent.click(await screen.findByRole('button', { name: /8\. Report/ }))
    expect(await screen.findByText(/Make a design and choose materials in step 5 first/)).toBeInTheDocument()
  })
})
