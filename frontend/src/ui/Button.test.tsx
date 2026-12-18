import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { Button } from './Button'
import { buttonClass } from './styles'

resetAfterEachTest()

describe('Button', () => {
  it('is a plain button that does not submit a form by accident', () => {
    render(<Button>Save</Button>)
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('type', 'button')
  })

  it('calls onClick', () => {
    const onClick = vi.fn()
    render(<Button onClick={onClick}>Go</Button>)
    fireEvent.click(screen.getByRole('button', { name: 'Go' }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('shows a spinner and cannot be pressed while loading', () => {
    const onClick = vi.fn()
    render(
      <Button loading onClick={onClick}>
        Saving
      </Button>,
    )
    const button = screen.getByRole('button', { name: 'Saving' })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
    fireEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })

  it('draws icons before and after the text', () => {
    render(
      <Button icon={<svg data-testid="before" />} iconAfter={<svg data-testid="after" />}>
        Next
      </Button>,
    )
    expect(screen.getByTestId('before')).toBeInTheDocument()
    expect(screen.getByTestId('after')).toBeInTheDocument()
  })

  it('looks different for each variant and size', () => {
    expect(buttonClass({ variant: 'primary' })).toContain('bg-brand')
    expect(buttonClass({ variant: 'danger' })).toContain('bg-bad')
    expect(buttonClass({ variant: 'secondary' })).toContain('border')
    expect(buttonClass({ variant: 'ghost' })).not.toContain('bg-brand')
    // 44 px tall on a phone for every size
    for (const size of ['sm', 'md', 'lg'] as const) {
      expect(buttonClass({ size })).toMatch(/min-h-1[12]/)
    }
    expect(buttonClass({ fullWidth: true })).toContain('w-full')
  })

  it('can be used as a submit button', () => {
    const onSubmit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault())
    render(
      <form onSubmit={onSubmit}>
        <Button type="submit">Send</Button>
      </form>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(onSubmit).toHaveBeenCalled()
  })
})
