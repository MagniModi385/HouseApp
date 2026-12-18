import type { Ref, TextareaHTMLAttributes } from 'react'

import { cn } from './cn'
import { useFieldControl } from './fieldContext'
import { controlClass } from './styles'

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean
  ref?: Ref<HTMLTextAreaElement>
}

export function Textarea({ invalid, className, id, rows = 4, ref, ...rest }: TextareaProps) {
  const field = useFieldControl()
  return (
    <textarea
      ref={ref}
      rows={rows}
      id={id ?? field?.id}
      aria-describedby={rest['aria-describedby'] ?? field?.describedBy}
      aria-invalid={invalid || field?.invalid || undefined}
      className={cn(controlClass, 'leading-6', className)}
      {...rest}
    />
  )
}
