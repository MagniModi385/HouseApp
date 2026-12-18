import { useId, type ReactNode } from 'react'

import { cn } from './cn'

export interface SegmentOption<T extends string> {
  value: T
  label: ReactNode
  icon?: ReactNode
  disabled?: boolean
}

interface SegmentedControlProps<T extends string> {
  /** Names the group for screen readers. */
  label: string
  options: SegmentOption<T>[]
  value: T
  onChange: (value: T) => void
  fullWidth?: boolean
  size?: 'sm' | 'md'
  className?: string
}

/** A short list of choices where exactly one is on. Real radio buttons underneath. */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  fullWidth,
  size = 'md',
  className,
}: SegmentedControlProps<T>) {
  const name = useId()
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        'inline-flex gap-0.5 rounded-control border border-line-strong bg-canvas p-0.5',
        fullWidth && 'flex w-full',
        className,
      )}
    >
      {options.map((option) => (
        <label key={option.value} className={cn('relative min-w-0', fullWidth && 'flex-1')}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            disabled={option.disabled}
            onChange={() => onChange(option.value)}
            className="peer sr-only"
          />
          <span
            className={cn(
              'flex cursor-pointer items-center justify-center gap-1.5 rounded-[0.4rem] border border-transparent px-3 text-center font-medium text-ink-soft transition-colors select-none',
              size === 'md' ? 'min-h-10 text-body sm:min-h-9' : 'min-h-9 text-small sm:min-h-7',
              'hover:text-ink peer-checked:border-line-strong peer-checked:bg-surface peer-checked:text-brand',
              'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand',
              'peer-disabled:cursor-not-allowed peer-disabled:opacity-50',
            )}
          >
            {option.icon}
            {option.label}
          </span>
        </label>
      ))}
    </div>
  )
}
