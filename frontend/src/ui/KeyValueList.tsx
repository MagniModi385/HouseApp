import type { ReactNode } from 'react'

import { cn } from './cn'

export interface KeyValueItem {
  label: ReactNode
  value: ReactNode
}

interface KeyValueListProps {
  items: KeyValueItem[]
  className?: string
}

/** Pairs like "Storeys: 2", as a proper description list. */
export function KeyValueList({ items, className }: KeyValueListProps) {
  return (
    <dl className={cn('divide-y divide-line text-body', className)}>
      {items.map((item, index) => (
        <div key={index} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2">
          <dt className="text-ink-soft">{item.label}</dt>
          <dd className="text-right font-medium text-ink tabular-nums">{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}
