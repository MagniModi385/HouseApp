import { useId, type ReactNode } from 'react'

import { cn } from './cn'
import { FieldContext } from './fieldContext'

interface FieldProps {
  label: string
  hint?: ReactNode
  /** What is wrong, in plain words. Marks the control as invalid. */
  error?: ReactNode
  /** Adds "(optional)" after the label. */
  optional?: boolean
  /** Hides the label visually (it is still read out). */
  hideLabel?: boolean
  children: ReactNode
  className?: string
}

/** A label, the control, a hint and an error, wired together for screen readers. */
export function Field({ label, hint, error, optional, hideLabel, children, className }: FieldProps) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined

  return (
    <FieldContext value={{ id, describedBy, invalid: Boolean(error) }}>
      <div className={cn('space-y-1.5', className)}>
        <label
          htmlFor={id}
          className={cn('block text-label font-medium text-ink', hideLabel && 'sr-only')}
        >
          {label}
          {optional && <span className="font-normal text-ink-soft"> (optional)</span>}
        </label>
        {children}
        {hint && (
          <p id={hintId} className="text-small text-ink-soft">
            {hint}
          </p>
        )}
        {error && (
          <p id={errorId} className="text-small font-medium text-bad">
            {error}
          </p>
        )}
      </div>
    </FieldContext>
  )
}
