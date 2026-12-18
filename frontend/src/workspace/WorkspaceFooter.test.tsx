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

const renderFooter = (current: Parameters<typeof WorkspaceFooter>[0]['current'], compact: boolean, onSelect = vi.fn()) => {
  render(
    <MemoryRouter>
      <WorkspaceFooter current={current} statuses={statuses} onSelect={onSelect} compact={compact} />
    </MemoryRouter>,
  )
  return onSelect
}

describe('WorkspaceFooter', () => {
  it('goes to the next and the previous step', () => {
    const onSelect = renderFooter('materials', false)
    fireEvent.click(screen.getByRole('button', { name: 'Next: Preview' }))
    expect(onSelect).toHaveBeenLastCalledWith('preview')
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(onSelect).toHaveBeenLastCalledWith('measure')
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

  it('the dots say when a step is locked and why', () => {
    renderFooter('details', true)
    expect(screen.getByRole('button', { name: '3. Outline the parts, locked: Add a photo first' })).toBeInTheDocument()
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

  it('shows the reason under a locked step, and keeps the step enabled', () => {
    render(<StepRail statuses={statuses} current="details" onSelect={() => {}} />)
    const locked = screen.getByRole('button', { name: /5\. Choose materials/ })
    expect(locked).toBeEnabled()
    expect(locked).toHaveAttribute('title', 'Measure a wall first')
    expect(locked).toHaveTextContent('Measure a wall first')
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
