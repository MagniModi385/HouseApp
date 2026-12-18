import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '../ui'

interface MoreOptionsProps {
  /** The words on the closed bar, for example "More options". */
  label: ReactNode
  /** Something small after the words, for example a count. */
  aside?: ReactNode
  defaultOpen?: boolean
  /** Called when it opens or closes, with the new state. */
  onToggle?: (open: boolean) => void
  className?: string
  children: ReactNode
}

/** A fold-away group: what most people never need stays out of sight until they ask for it. */
export function MoreOptions({ label, aside, defaultOpen, onToggle, className, children }: MoreOptionsProps) {
  return (
    <details
      className={cn('group', className)}
      open={defaultOpen}
      onToggle={onToggle ? (e) => onToggle(e.currentTarget.open) : undefined}
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-control text-body font-medium text-ink-soft select-none hover:text-ink [&::-webkit-details-marker]:hidden">
        {label}
        {aside}
        <ChevronDown
          aria-hidden="true"
          className="size-4 transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="space-y-4 pt-2 pb-1">{children}</div>
    </details>
  )
}
