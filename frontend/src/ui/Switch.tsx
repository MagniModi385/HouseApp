import { useId, type ChangeEvent, type InputHTMLAttributes, type ReactNode, type Ref } from 'react'

import { cn } from './cn'
import { useFieldControl } from './fieldContext'

export interface SwitchProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'children' | 'onChange' | 'role'> {
  label: ReactNode
  description?: ReactNode
  onCheckedChange?: (checked: boolean) => void
  ref?: Ref<HTMLInputElement>
}

/** An on/off setting. A real checkbox underneath, so the keyboard and screen readers just work. */
export function Switch({ label, description, onCheckedChange, className, id, ref, ...rest }: SwitchProps) {
  const field = useFieldControl()
  const generated = useId()
  const inputId = id ?? field?.id ?? generated
  const descriptionId = description ? `${inputId}-description` : undefined
  return (
    <div className={cn('flex items-start gap-3 text-body text-ink', className)}>
      <input
        ref={ref}
        type="checkbox"
        role="switch"
        id={inputId}
        aria-describedby={[rest['aria-describedby'] ?? field?.describedBy, descriptionId].filter(Boolean).join(' ') || undefined}
        onChange={(event: ChangeEvent<HTMLInputElement>) => onCheckedChange?.(event.target.checked)}
        className={cn(
          'relative mt-0.5 h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full border border-ink-faint bg-ink-faint transition-colors',
          'checked:border-brand checked:bg-brand disabled:cursor-not-allowed disabled:opacity-50',
          "after:absolute after:top-0.5 after:left-0.5 after:size-4.5 after:rounded-full after:bg-white after:transition-transform after:content-['']",
          'checked:after:translate-x-5.5',
        )}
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
