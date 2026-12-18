import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { IconButton } from './IconButton'

resetAfterEachTest()

describe('IconButton', () => {
  it('is named by its label and shows it as a tooltip', () => {
    render(<IconButton label="Close" icon={<svg />} />)
    const button = screen.getByRole('button', { name: 'Close' })
    expect(button).toHaveAttribute('title', 'Close')
  })

  it('hides the icon from screen readers and handles clicks', () => {
    const onClick = vi.fn()
    render(<IconButton label="Delete" icon={<svg data-testid="icon" />} onClick={onClick} />)
    expect(screen.getByTestId('icon').parentElement).toHaveAttribute('aria-hidden', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(onClick).toHaveBeenCalled()
  })

  it('can be disabled', () => {
    render(<IconButton label="Delete" icon={<svg />} disabled />)
    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled()
  })
})
