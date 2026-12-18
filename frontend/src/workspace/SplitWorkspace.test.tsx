import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { SplitWorkspace } from './SplitWorkspace'

resetAfterEachTest()

describe('SplitWorkspace', () => {
  it('puts the photo before the panel (photo left, or on top on a phone)', () => {
    render(<SplitWorkspace photo={<p>the photo</p>} panel={<p>the panel</p>} />)
    const photo = screen.getByText('the photo')
    const panel = screen.getByText('the panel')
    expect(photo.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('has an optional header above both', () => {
    render(<SplitWorkspace header={<p>the tools</p>} photo={<p>the photo</p>} panel={<p>the panel</p>} />)
    const header = screen.getByText('the tools')
    expect(header.compareDocumentPosition(screen.getByText('the photo')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('splits about 60 / 40 on a wide area and stacks on a narrow one', () => {
    const { container } = render(<SplitWorkspace photo={<p>a</p>} panel={<p>b</p>} />)
    const root = container.firstElementChild as HTMLElement
    expect(root).toHaveClass('@container')
    const grid = root.querySelector('div.grid') as HTMLElement
    expect(grid.className).toContain('@4xl:grid-cols-[minmax(0,3fr)_minmax(20rem,2fr)]')
  })

  it('keeps the photo in view while the panel scrolls, unless told not to', () => {
    const { rerender } = render(<SplitWorkspace photo={<p>photo</p>} panel={<p>panel</p>} />)
    expect(screen.getByText('photo').parentElement?.className).toContain('@4xl:sticky')
    rerender(<SplitWorkspace photo={<p>photo</p>} panel={<p>panel</p>} stickyPhoto={false} />)
    expect(screen.getByText('photo').parentElement?.className).not.toContain('sticky')
  })

  it('names the two areas as landmarks when asked to', () => {
    render(<SplitWorkspace photo={<p>a</p>} panel={<p>b</p>} photoLabel="Your photo" panelLabel="Materials" />)
    expect(screen.getByRole('region', { name: 'Your photo' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Materials' })).toBeInTheDocument()
  })

  it('is not a landmark by default', () => {
    render(<SplitWorkspace photo={<p>a</p>} panel={<p>b</p>} />)
    expect(screen.queryByRole('region')).toBeNull()
  })
})
