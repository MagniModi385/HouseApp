import { useSaveStateStore } from '../store/saveStateStore'
import { SaveState } from '../ui'

/** The header's save indicator: shows whatever the open step reported (see `useReportSaveState`), nothing otherwise. */
export function SaveStateIndicator() {
  const state = useSaveStateStore((s) => s.state)
  const label = useSaveStateStore((s) => s.label)
  if (state === null) return null
  return <SaveState state={state} label={label ?? undefined} />
}
