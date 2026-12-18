import { useId, type InputHTMLAttributes, type ReactNode, type Ref } from 'react'

import { cn } from './cn'
import { useFieldControl } from './fieldContext'

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'children'> {
  label: ReactNode
  description?: ReactNode
  ref?: Ref<HTMLInputElement>
}

export function Checkbox({ label, description, className, id, ref, ...rest }: CheckboxProps) {
  const field = useFieldControl()
  const generated = useId()
  const inputId = id ?? field?.id ?? generated
  const descriptionId = description ? `${inputId}-description` : undefined
  return (
    <div className={cn('flex items-start gap-3 text-body text-ink', className)}>
      <input
        ref={ref}
        type="checkbox"
        id={inputId}
        aria-describedby={[rest['aria-describedby'] ?? field?.describedBy, descriptionId].filter(Boolean).join(' ') || undefined}
        className="mt-0.5 size-5 shrink-0 cursor-pointer accent-brand disabled:cursor-not-allowed"
        {...rest}
      />
      <div>
        <label htmlFor={inputId} className="cursor-pointer">
          {label}
        </label>
        {description && (
          <p id={descriptionId} className="text-small text-ink-soft">
            {description}
          </p>
        )}
      </div>
    </div>
  )
}
