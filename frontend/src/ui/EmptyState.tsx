import type { ReactNode } from 'react'

import { cn } from './cn'

interface EmptyStateProps {
  icon?: ReactNode
  title: string
  children?: ReactNode
  /** The one thing to do next. */
  action?: ReactNode
  /** The heading level of the title (the page title is level 1). */
  as?: 'h1' | 'h2' | 'h3'
  className?: string
}

export function EmptyState({ icon, title, children, action, as: Heading = 'h2', className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center rounded-card border border-dashed border-line-strong bg-surface px-6 py-10 text-center',
        className,
      )}
    >
      {icon && (
        <div
          aria-hidden="true"
          className="mb-4 flex size-14 items-center justify-center rounded-full bg-brand-tint text-brand [&>svg]:size-7"
        >
          {icon}
        </div>
      )}
      <Heading className="text-title text-ink">{title}</Heading>
      {children && <div className="mt-1 max-w-prose text-body text-ink-soft">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
