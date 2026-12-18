import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { Dialog } from './Dialog'

resetAfterEachTest()

function Demo({ onClose = () => {} }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open it
      </button>
      <Dialog
        open={open}
        onClose={() => {
          onClose()
          setOpen(false)
        }}
        title="New project"
        description="Give it a name."
        footer={<button type="button">Create</button>}
      >
        <label>
          Name <input />
        </label>
      </Dialog>
    </>
  )
}

describe('Dialog', () => {
  it('is not on the page until it is open', () => {
    render(<Demo />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('is a modal dialog with a title and a description', () => {
    render(<Demo />)
    fireEvent.click(screen.getByRole('button', { name: 'Open it' }))
    const dialog = screen.getByRole('dialog', { name: 'New project' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveAccessibleDescription('Give it a name.')
  })

  it('puts the focus on the first field, not on the close button', () => {
    render(<Demo />)
    fireEvent.click(screen.getByRole('button', { name: 'Open it' }))
    expect(screen.getByLabelText('Name')).toHaveFocus()
  })

  it('keeps the Tab key inside the dialog', () => {
    render(<Demo />)
    fireEvent.click(screen.getByRole('button', { name: 'Open it' }))
    const close = screen.getByRole('button', { name: 'Close' })
    const create = screen.getByRole('button', { name: 'Create' })

    create.focus()
    fireEvent.keyDown(create, { key: 'Tab' })
    expect(close).toHaveFocus()

    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true })
    expect(create).toHaveFocus()
  })

  it('pulls the focus back if it escapes', () => {
    render(
      <>
        <button type="button">Outside</button>
        <Demo />
      </>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Open it' }))
    screen.getByRole('button', { name: 'Outside' }).focus()
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true)
  })

  it('closes on Escape and gives the focus back to the button that opened it', () => {
    const onClose = vi.fn()
    render(<Demo onClose={onClose} />)
    const opener = screen.getByRole('button', { name: 'Open it' })
    opener.focus()
    fireEvent.click(opener)
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(opener).toHaveFocus()
  })

  it('closes from the Close button and from a click outside', () => {
    const onClose = vi.fn()
    render(<Demo onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'Open it' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Open it' }))
    fireEvent.mouseDown(screen.getByTestId('dialog-backdrop'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('cannot be dismissed while something is being saved', () => {
    const onClose = vi.fn()
    render(
      <Dialog open onClose={onClose} title="Saving" dismissible={false}>
        Wait
      </Dialog>,
    )
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.mouseDown(screen.getByTestId('dialog-backdrop'))
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull()
  })

  it('stops the page behind it from scrolling', () => {
    const { rerender } = render(<Dialog open onClose={() => {}} title="T" />)
    expect(document.body.style.overflow).toBe('hidden')
    rerender(<Dialog open={false} onClose={() => {}} title="T" />)
    expect(document.body.style.overflow).not.toBe('hidden')
  })
})
