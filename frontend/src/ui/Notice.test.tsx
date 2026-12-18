import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { Notice } from './Notice'

resetAfterEachTest()

describe('Notice', () => {
  it('shows a title, a message and an action', () => {
    render(
      <Notice tone="warn" title="Out of date" action={<button type="button">Update it</button>}>
        Your choices changed.
      </Notice>,
    )
    expect(screen.getByText('Out of date')).toBeInTheDocument()
    expect(screen.getByText('Your choices changed.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Update it' })).toBeInTheDocument()
  })

  it('is only announced when it asks to be', () => {
    const { rerender } = render(<Notice>Plain</Notice>)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
    rerender(
      <Notice tone="bad" role="alert">
        Wrong
      </Notice>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Wrong')
  })

  it('uses a different colour for each tone', () => {
    const { rerender } = render(<Notice tone="info">Text</Notice>)
    expect(screen.getByText('Text').closest('div[class*="rounded-card"]')).toHaveClass('bg-brand-tint')
    rerender(<Notice tone="ok">Text</Notice>)
    expect(screen.getByText('Text').closest('div[class*="rounded-card"]')).toHaveClass('bg-ok-tint')
    rerender(<Notice tone="bad">Text</Notice>)
    expect(screen.getByText('Text').closest('div[class*="rounded-card"]')).toHaveClass('bg-bad-tint')
  })
})
