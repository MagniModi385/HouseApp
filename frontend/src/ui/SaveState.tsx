import { CircleX, CloudCheck, RefreshCw, TriangleExclamationPoint } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from './cn'
import { Spinner } from './Spinner'

export type SaveStateValue = 'saved' | 'saving' | 'unsaved' | 'stale' | 'failed'

interface SaveStateProps {
  state: SaveStateValue
  /** Replaces the default words, for example "Preview is out of date". */
  label?: string
  /** Announce changes to screen readers. Off by default so a screen with its own message is not read twice. */
  live?: boolean
  className?: string
}

const COPY: Record<SaveStateValue, { text: string; tone: string; icon: ReactNode }> = {
  saved: { text: 'All changes saved', tone: 'text-ink-soft', icon: <CloudCheck className="text-ok" /> },
  saving: { text: 'Saving…', tone: 'text-ink-soft', icon: <Spinner size="sm" /> },
  unsaved: {
    text: 'Not saved yet',
    tone: 'text-warn',
    icon: <TriangleExclamationPoint />,
  },
  stale: { text: 'Needs updating', tone: 'text-warn', icon: <RefreshCw /> },
  failed: { text: "Couldn't save", tone: 'text-bad', icon: <CircleX /> },
}

/** The one place that says whether your work is kept. Words and an icon, never colour alone. */
export function SaveState({ state, label, live = false, className }: SaveStateProps) {
  const { text, tone, icon } = COPY[state]
  return (
    <span
      data-state={state}
      aria-live={live ? 'polite' : undefined}
      className={cn('inline-flex items-center gap-1.5 text-small font-medium [&>svg]:size-4', tone, className)}
    >
      <span aria-hidden="true" className="inline-flex [&>svg]:size-4">
        {icon}
      </span>
      {label ?? text}
    </span>
  )
}
