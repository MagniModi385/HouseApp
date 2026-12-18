import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'

import { cn } from './cn'

export interface TabItem<T extends string> {
  value: T
  label: ReactNode
  /** What shows under the tab when it is selected. */
  content?: ReactNode
  disabled?: boolean
}

interface TabsProps<T extends string> {
  /** Names the tab list for screen readers. */
  label: string
  items: TabItem<T>[]
  value: T
  onChange: (value: T) => void
  className?: string
}

/** Tabs that follow the WAI-ARIA pattern: arrow keys move between tabs, Home and End jump. */
export function Tabs<T extends string>({ label, items, value, onChange, className }: TabsProps<T>) {
  const base = useId()
  const refs = useRef(new Map<string, HTMLButtonElement>())
  const enabled = items.filter((item) => !item.disabled)
  const active = items.find((item) => item.value === value)

  function onKeyDown(event: KeyboardEvent) {
    const index = enabled.findIndex((item) => item.value === value)
    let next = -1
    if (event.key === 'ArrowRight') next = (index + 1) % enabled.length
    else if (event.key === 'ArrowLeft') next = (index - 1 + enabled.length) % enabled.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = enabled.length - 1
    if (next < 0) return
    event.preventDefault()
    const target = enabled[next]
    onChange(target.value)
    refs.current.get(target.value)?.focus()
  }

  return (
    <div className={className}>
      <div
        role="tablist"
        aria-label={label}
        onKeyDown={onKeyDown}
        className="flex gap-1 overflow-x-auto border-b border-line"
      >
        {items.map((item) => {
          const selected = item.value === value
          return (
            <button
              key={item.value}
              ref={(node) => {
                if (node) refs.current.set(item.value, node)
                else refs.current.delete(item.value)
              }}
              type="button"
              role="tab"
              id={`${base}-tab-${item.value}`}
              aria-selected={selected}
              aria-controls={`${base}-panel-${item.value}`}
              tabIndex={selected ? 0 : -1}
              disabled={item.disabled}
              onClick={() => onChange(item.value)}
              className={cn(
                '-mb-px min-h-11 shrink-0 border-b-2 px-4 text-body font-medium whitespace-nowrap transition-colors sm:min-h-10',
                selected
                  ? 'border-brand text-brand'
                  : 'border-transparent text-ink-soft hover:text-ink',
                'disabled:cursor-not-allowed disabled:opacity-50',
              )}
            >
              {item.label}
            </button>
          )
        })}
      </div>
      {active?.content != null && (
        <div
          role="tabpanel"
          id={`${base}-panel-${active.value}`}
          aria-labelledby={`${base}-tab-${active.value}`}
          tabIndex={0}
          className="pt-4"
        >
          {active.content}
        </div>
      )}
    </div>
  )
}
