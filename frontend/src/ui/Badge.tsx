import type { ReactNode } from 'react'

import { cn } from './cn'

export type Tone = 'neutral' | 'brand' | 'ok' | 'warn' | 'bad'

interface BadgeProps {
  tone?: Tone
  icon?: ReactNode
  children: ReactNode
  className?: string
}

const TONES: Record<Tone, string> = {
  neutral: 'bg-line text-ink-soft',
  brand: 'bg-brand-tint text-brand-strong',
  ok: 'bg-ok-tint text-ok',
  warn: 'bg-warn-tint text-warn',
  bad: 'bg-bad-tint text-bad',
}

/** A small status label. Always carries words (and optionally an icon), never colour alone. */
export function Badge({ tone = 'neutral', icon, children, className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-label font-medium whitespace-nowrap [&>svg]:size-3.5',
        TONES[tone],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  )
}
