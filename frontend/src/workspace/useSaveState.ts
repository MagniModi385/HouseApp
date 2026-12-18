import { useEffect } from 'react'

import { useSaveStateStore } from '../store/saveStateStore'
import type { SaveStateValue } from '../ui/SaveState'

/** The current value of the header's save indicator (null: no step reports), and a way to set it. */
export function useSaveState(): {
  state: SaveStateValue | null
  label: string | null
  setSaveState: (state: SaveStateValue, label?: string | null) => void
} {
  const state = useSaveStateStore((s) => s.state)
  const label = useSaveStateStore((s) => s.label)
  const setSaveState = useSaveStateStore((s) => s.set)
  return { state, label, setSaveState }
}

/**
 * For a step screen: call it on every render with the screen's own state and the header follows.
 * The indicator is hidden again when the screen goes away.
 *
 *   useReportSaveState(saving ? 'saving' : dirty ? 'unsaved' : 'saved')
 */
export function useReportSaveState(state: SaveStateValue, label?: string | null): void {
  useEffect(() => {
    useSaveStateStore.getState().set(state, label ?? null)
  }, [state, label])
  useEffect(() => () => useSaveStateStore.getState().reset(), [])
}
