import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { useUiStore } from '../store/uiStore'
import { ToastHost } from './ToastHost'

resetAfterEachTest()

describe('ToastHost', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('shows nothing when there is nothing to say', () => {
    const { container } = render(<ToastHost />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows what happened and how to fix it, and can be dismissed', () => {
    render(<ToastHost />)
    act(() => {
      useUiStore.getState().addToast({ tone: 'error', message: 'It did not save.', fix: 'Try again in a moment.' })
    })
    const toast = screen.getByRole('alert')
    expect(toast).toHaveTextContent('It did not save.')
    expect(toast).toHaveTextContent('Try again in a moment.')
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('a problem stays until it is dismissed', () => {
    render(<ToastHost />)
    act(() => {
      useUiStore.getState().addToast({ tone: 'error', message: 'Wrong' })
    })
    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('good news and information go away on their own', () => {
    render(<ToastHost />)
    act(() => {
      useUiStore.getState().addToast({ tone: 'success', message: 'Saved' })
      useUiStore.getState().addToast({ tone: 'info', message: 'FYI' })
    })
    expect(screen.getAllByRole('alert')).toHaveLength(2)
    act(() => {
      vi.advanceTimersByTime(7000)
    })
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
