import { create } from 'zustand'

import type { SaveStateValue } from '../ui/SaveState'

interface SaveStateStore {
  /** What the open step reported; null while no step reports (the indicator is then hidden). */
  state: SaveStateValue | null
  /** Replaces the default words of the indicator, for example "Preview is out of date". */
  label: string | null
  set: (state: SaveStateValue, label?: string | null) => void
  reset: () => void
}

/**
 * What the save indicator in the project header shows. One project is open at a time, so one
 * global value is enough. Step screens drive it through `useReportSaveState` (workspace/useSaveState).
 * Until a step reports, nothing is shown: "All changes saved" must never be claimed for a screen
 * that does not track its changes.
 */
export const useSaveStateStore = create<SaveStateStore>((set) => ({
  state: null,
  label: null,
  set: (state, label = null) => set({ state, label }),
  reset: () => set({ state: null, label: null }),
}))
