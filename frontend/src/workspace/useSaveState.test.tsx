import { act, render, renderHook, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { useSaveStateStore } from '../store/saveStateStore'
import { resetAfterEachTest } from '../test/hooks'
import { SaveStateIndicator } from './SaveStateIndicator'
import { useReportSaveState, useSaveState } from './useSaveState'

resetAfterEachTest()

function Step({ state, label }: { state: 'saved' | 'saving' | 'unsaved' | 'stale' | 'failed'; label?: string }) {
  useReportSaveState(state, label)
  return <p>a step</p>
}

describe('save state', () => {
  it('shows nothing until a step reports (so it never claims "saved" for a screen that does not track it)', () => {
    render(<SaveStateIndicator />)
    expect(screen.queryByText(/saved|saving/i)).toBeNull()
  })

  it('follows the open step', () => {
    render(
      <>
        <SaveStateIndicator />
        <Step state="unsaved" />
      </>,
    )
    expect(screen.getByText('Not saved yet')).toBeInTheDocument()
  })

  it('changes as the step changes', () => {
    const { rerender } = render(
      <>
        <SaveStateIndicator />
        <Step state="unsaved" />
      </>,
    )
    rerender(
      <>
        <SaveStateIndicator />
        <Step state="saving" />
      </>,
    )
    expect(screen.getByText('Saving…')).toBeInTheDocument()
    rerender(
      <>
        <SaveStateIndicator />
        <Step state="stale" label="The preview is out of date" />
      </>,
    )
    expect(screen.getByText('The preview is out of date')).toBeInTheDocument()
  })

  it('is hidden again when the step goes away', () => {
    const { rerender } = render(
      <>
        <SaveStateIndicator />
        <Step state="failed" />
      </>,
    )
    expect(screen.getByText("Couldn't save")).toBeInTheDocument()
    rerender(<SaveStateIndicator />)
    expect(screen.queryByText("Couldn't save")).toBeNull()
    expect(useSaveStateStore.getState().state).toBeNull()
  })

  it('useSaveState reads and sets the value directly', () => {
    const { result } = renderHook(() => useSaveState())
    expect(result.current.state).toBeNull()
    act(() => result.current.setSaveState('saving'))
    expect(result.current.state).toBe('saving')
    act(() => useSaveStateStore.getState().reset())
  })
})
