/* eslint-disable react/only-export-components -- the class strings below are kept for screens that have not moved to `ui` yet */
import type { ReactNode } from 'react'

import { buttonClass, controlClass } from '../ui'

interface FormFieldProps {
  id: string
  label: string
  hint?: string
  children: ReactNode
}

/**
 * The older label-plus-control wrapper. New screens use `Field` from `../ui`; this stays so the
 * screens that have not moved yet keep working (and look like the rest).
 */
export function FormField({ id, label, hint, children }: FormFieldProps) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-label font-medium text-ink">
        {label}
      </label>
      {children}
      {hint && <p className="text-small text-ink-soft">{hint}</p>}
    </div>
  )
}

// Class strings of the old screens, now built from the same pieces as the `ui` components.
export const inputClass = controlClass

export const primaryButtonClass = buttonClass({ variant: 'primary', size: 'md' })

export const secondaryButtonClass = buttonClass({ variant: 'secondary', size: 'sm' })
