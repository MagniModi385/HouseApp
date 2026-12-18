import type { ReactNode } from 'react'

import { cn } from '../../ui'

interface ToolButtonProps {
  /** What it does: the accessible name, and the first line of the tooltip. */
  label: string
  icon: ReactNode
  /** Words shown next to the icon (from 640 px up). The accessible name stays `label`. */
  text?: string
  /** Show the words on a phone too (they are hidden below 640 px by default). */
  textOnPhone?: boolean
  /** For a tool that stays on: whether it is the one in use. */
  pressed?: boolean
  /** For a button that opens more tools: whether they are showing. */
  expanded?: boolean
  disabled?: boolean
  /** A second tooltip line, for example why the tool cannot be used right now. */
  hint?: string
  onClick: () => void
}

/** An icon button for the editor's toolbar, with a tooltip on hover and keyboard focus. */
export function ToolButton({ label, icon, text, textOnPhone, pressed, expanded, disabled, hint, onClick }: ToolButtonProps) {
  return (
    <span className="group relative inline-flex">
      <button
        type="button"
        aria-label={label}
        aria-pressed={pressed}
        aria-expanded={expanded}
        disabled={disabled}
        onClick={onClick}
        className={cn(
          'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-control text-body font-medium transition-colors sm:min-h-10 sm:min-w-10',
          text && (textOnPhone ? 'px-3' : 'px-3 max-sm:px-0'),
          pressed
            ? 'bg-brand text-white hover:bg-brand-strong'
            : 'text-ink-soft hover:bg-line hover:text-ink active:bg-line-strong',
          'disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-ink-soft',
        )}
      >
        <span aria-hidden="true" className="inline-flex [&>svg]:size-5">
          {icon}
        </span>
        {text && (
          <span aria-hidden="true" className={textOnPhone ? undefined : 'max-sm:hidden'}>
            {text}
          </span>
        )}
      </button>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-full left-1/2 z-30 mt-1.5 hidden w-max max-w-56 -translate-x-1/2 rounded-control bg-ink px-2 py-1 text-center text-small text-white group-hover:block group-has-[:focus-visible]:block"
      >
        {label}
        {hint && <span className="block text-white/80">{hint}</span>}
      </span>
    </span>
  )
}
