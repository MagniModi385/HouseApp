import type { ReactNode } from 'react'

import { cn } from './cn'

interface StatProps {
  label: ReactNode
  value: ReactNode
  hint?: ReactNode
  /** `lg` for the headline numbers of a page, `sm` for a compact strip. */
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

const VALUE = {
  sm: 'text-heading',
  md: 'text-title',
  lg: 'text-display',
}

/** One number with its name and, optionally, a line of explanation. */
export function Stat({ label, value, hint, size = 'md', className }: StatProps) {
  return (
    <div className={cn('min-w-0', className)}>
      <div className="text-label text-ink-soft">{label}</div>
      <div className={cn('font-semibold text-ink tabular-nums', VALUE[size])}>{value}</div>
      {hint && <div className="text-small text-ink-soft">{hint}</div>}
    </div>
  )
}
