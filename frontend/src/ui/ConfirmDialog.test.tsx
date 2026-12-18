import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { ConfirmDialog } from './ConfirmDialog'

resetAfterEachTest()

function setup(over: Partial<React.ComponentProps<typeof ConfirmDialog>> = {}) {
  const onConfirm = vi.fn()
  const onCancel = vi.fn()
  render(
    <ConfirmDialog
      open
      title="Delete Design 2?"
      confirmLabel="Yes, delete"
      cancelLabel="Keep it"
      onConfirm={onConfirm}
      onCancel={onCancel}
      {...over}
    >
      Its materials are lost.
    </ConfirmDialog>,
  )
  return { onConfirm, onCancel }
}

describe('ConfirmDialog', () => {
  it('names what is lost', () => {
    setup()
    expect(screen.getByRole('dialog', { name: 'Delete Design 2?' })).toHaveAccessibleDescription('Its materials are lost.')
  })

  it('starts on the safe button, so Enter cannot delete by accident', () => {
    setup()
    expect(screen.getByRole('button', { name: 'Keep it' })).toHaveFocus()
  })

  it('confirms and cancels', () => {
    const { onConfirm, onCancel } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))
    expect(onConfirm).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }))
    expect(onCancel).toHaveBeenCalled()
  })

  it('cancels on Escape', () => {
    const { onCancel } = setup()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onCancel).toHaveBeenCalled()
  })

  it('cannot be pressed twice while working', () => {
    const { onCancel } = setup({ loading: true })
    expect(screen.getByRole('button', { name: 'Yes, delete' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Keep it' })).toBeDisabled()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('a dangerous action is red, an ordinary one is blue', () => {
    const { rerender } = render(
      <ConfirmDialog open title="T" confirmLabel="Do it" onConfirm={() => {}} onCancel={() => {}} />,
    )
    expect(screen.getByRole('button', { name: 'Do it' })).toHaveClass('bg-bad')
    rerender(
      <ConfirmDialog open tone="primary" title="T" confirmLabel="Do it" onConfirm={() => {}} onCancel={() => {}} />,
    )
    expect(screen.getByRole('button', { name: 'Do it' })).toHaveClass('bg-brand')
  })
})
