import { ChevronDown } from 'lucide-react'
import type { Ref, SelectHTMLAttributes } from 'react'

import { cn } from './cn'
import { useFieldControl } from './fieldContext'
import { controlClass } from './styles'

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean
  /** Classes for the wrapper (use it to set a width). */
  wrapperClassName?: string
  ref?: Ref<HTMLSelectElement>
}

/** A native select (so it works well on a phone) with a visible arrow. */
export function Select({ invalid, className, wrapperClassName, id, ref, children, ...rest }: SelectProps) {
  const field = useFieldControl()
  return (
    <div className={cn('relative', wrapperClassName)}>
      <select
        ref={ref}
        id={id ?? field?.id}
        aria-describedby={rest['aria-describedby'] ?? field?.describedBy}
        aria-invalid={invalid || field?.invalid || undefined}
        className={cn(controlClass, 'appearance-none pr-10', className)}
        {...rest}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-soft"
      />
    </div>
  )
}
