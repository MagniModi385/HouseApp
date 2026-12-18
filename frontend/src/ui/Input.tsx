import type { InputHTMLAttributes, ReactNode, Ref } from 'react'

import { cn } from './cn'
import { useFieldControl } from './fieldContext'
import { controlBoxClass, controlClass } from './styles'

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'prefix'> {
  /** Text inside the box before the value, for example the rupee sign. */
  prefix?: ReactNode
  /** Text inside the box after the value, for example "%". */
  suffix?: ReactNode
  /** A button inside the box on the right, for example show or hide password. */
  endAdornment?: ReactNode
  invalid?: boolean
  ref?: Ref<HTMLInputElement>
}

export function Input({
  prefix,
  suffix,
  endAdornment,
  invalid,
  className,
  id,
  ref,
  ...rest
}: InputProps) {
  const field = useFieldControl()
  const controlProps = {
    id: id ?? field?.id,
    'aria-describedby': rest['aria-describedby'] ?? field?.describedBy,
    'aria-invalid': invalid || field?.invalid || undefined,
  }
  const adorned = prefix != null || suffix != null || endAdornment != null

  if (!adorned) {
    return <input ref={ref} className={cn(controlClass, className)} {...controlProps} {...rest} />
  }

  return (
    <div
      aria-invalid={controlProps['aria-invalid']}
      className={cn(
        controlBoxClass,
        'flex min-h-11 items-center gap-2 px-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand sm:min-h-10',
        className,
      )}
    >
      {prefix != null && <span className="shrink-0 text-ink-soft">{prefix}</span>}
      <input
        ref={ref}
        className="min-w-0 flex-1 self-stretch bg-transparent py-2 text-body text-ink outline-none placeholder:text-ink-faint focus-visible:outline-none disabled:cursor-not-allowed"
        {...controlProps}
        {...rest}
      />
      {suffix != null && <span className="shrink-0 text-ink-soft">{suffix}</span>}
      {endAdornment != null && <span className="-mr-2 shrink-0">{endAdornment}</span>}
    </div>
  )
}
