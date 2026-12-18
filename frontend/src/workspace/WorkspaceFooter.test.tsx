import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { computeStepStatuses } from './stepStatus'
import { StepRail } from './StepRail'
import { StepNotice } from './StepNotice'
import { WorkspaceFooter } from './WorkspaceFooter'

resetAfterEachTest()

const statuses = computeStepStatuses({
  images: [],
  measurements: { project_version: 1, sides: [], totals: {}, warnings: [] },
  variants: [],
  design: null,
  estimate: null,
})

const allDone = Object.fromEntries(
  Object.keys(statuses).map((id) => [id, { state: 'done' }]),
) as unknown as typeof statuses

const renderFooter = (
  current: Parameters<typeof WorkspaceFooter>[0]['current'],
  compact: boolean,
  onSelect = vi.fn(),
  using = statuses,
) => {
  render(
    <MemoryRouter>
      <WorkspaceFooter current={current} statuses={using} onSelect={onSelect} compact={compact} />
    </MemoryRouter>,
  )
  return onSelect
}

describe('WorkspaceFooter', () => {
  it('goes to the next and the previous step', () => {
    const onSelect = renderFooter('materials', false, vi.fn(), allDone)
    fireEvent.click(screen.getByRole('button', { name: 'Next: Preview' }))
    expect(onSelect).toHaveBeenLastCalledWith('preview')
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(onSelect).toHaveBeenLastCalledWith('measure')
  })

  it('will not go on until the step is complete, and says what is missing', () => {
    const onSelect = renderFooter('upload', false)
    const next = screen.getByRole('button', { name: 'Next: Outline the parts' })
    expect(next).toBeDisabled()
    fireEvent.click(next)
    expect(onSelect).not.toHaveBeenCalled()
    expect(screen.getByText('To go on: add at least one photo of the house.')).toBeInTheDocument()
  })

  it('is open once the step is complete', () => {
    renderFooter('upload', false, vi.fn(), { ...statuses, upload: { state: 'done' }, regions: { state: 'todo' } })
    expect(screen.getByRole('button', { name: 'Next: Outline the parts' })).toBeEnabled()
  })

  it('has no Back on the first step, and finishes on the last', () => {
    renderFooter('details', false)
    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled()
  })

  it('the last step goes back to the projects instead of Next', () => {
    renderFooter('report', false)
    expect(screen.queryByRole('button', { name: /^Next/ })).toBeNull()
    expect(screen.getByRole('link', { name: /back to your projects/i })).toHaveAttribute('href', '/')
  })

  it('on desktop it is the plain footer: no step dots', () => {
    renderFooter('materials', false)
    expect(screen.queryByRole('navigation', { name: 'Steps' })).toBeNull()
  })

  it('on a phone it is a bar with the step, eight dots and Back and Next', () => {
    const onSelect = renderFooter('materials', true)
    expect(screen.getByText('Step 5 of 8: Choose materials')).toBeInTheDocument()
    const dots = screen.getAllByRole('button', { name: /^\d\. / })
    expect(dots).toHaveLength(8)
    // named like the desktop rail, so the same scripts and tests find them
    fireEvent.click(screen.getByRole('button', { name: /5\. Choose materials/ }))
    expect(onSelect).toHaveBeenLastCalledWith('materials')
    expect(screen.getByRole('button', { name: /5\. Choose materials/ })).toHaveAttribute('aria-current', 'step')
    expect(screen.getByRole('button', { name: 'Next: Preview' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument()
  })

  it('the dots say when a step is locked and why, and a locked dot does not open', () => {
    const onSelect = renderFooter('upload', true)
    const dot = screen.getByRole('button', { name: '3. Outline the parts, locked: Finish step 2 first' })
    expect(dot).toBeDisabled()
    fireEvent.click(dot)
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('every dot is 44 px square for fingers', () => {
    renderFooter('details', true)
    for (const dot of screen.getAllByRole('button', { name: /^\d\. / })) expect(dot).toHaveClass('size-11')
  })
})

describe('StepRail', () => {
  it('lists the steps in three groups, each a button named "N. Label"', () => {
    const onSelect = vi.fn()
    render(<StepRail statuses={statuses} current="upload" onSelect={onSelect} />)
    for (const group of ['Set up', 'Measure', 'Design']) expect(screen.getByText(group)).toBeInTheDocument()
    expect(screen.getAllByRole('button')).toHaveLength(8)
    fireEvent.click(screen.getByRole('button', { name: /2\. Upload photos/ }))
    expect(onSelect).toHaveBeenCalledWith('upload')
    expect(screen.getByRole('button', { name: /2\. Upload photos/ })).toHaveAttribute('aria-current', 'step')
    expect(screen.getByRole('button', { name: /1\. Project details/ })).not.toHaveAttribute('aria-current')
  })

  it('shows the reason under a locked step, and the locked step does not open', () => {
    const onSelect = vi.fn()
    render(<StepRail statuses={statuses} current="upload" onSelect={onSelect} />)
    const locked = screen.getByRole('button', { name: /5\. Choose materials/ })
    expect(locked).toBeDisabled()
    expect(locked).toHaveAttribute('title', 'Finish step 2 first')
    expect(locked).toHaveTextContent('Finish step 2 first')
    fireEvent.click(locked)
    expect(onSelect).not.toHaveBeenCalled()
  })
})

describe('StepNotice', () => {
  it('says what is missing and offers the step that fixes it', () => {
    const onGoTo = vi.fn()
    render(<StepNotice status={{ state: 'locked', reason: 'Add a photo first', fix: 'upload' }} onGoTo={onGoTo} />)
    expect(screen.getByText('This step is not ready yet')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Go to step 2: Upload photos' }))
    expect(onGoTo).toHaveBeenCalledWith('upload')
  })

  it('shows nothing for a step that is open', () => {
    const { container } = render(<StepNotice status={{ state: 'todo' }} onGoTo={() => {}} />)
    expect(container).toBeEmptyDOMElement()
  })
})
