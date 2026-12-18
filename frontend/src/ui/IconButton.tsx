import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'

import { cn } from './cn'

export interface IconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-label'> {
  /** What the button does. Shown as the tooltip and read out by screen readers. */
  label: string
  icon: ReactNode
  variant?: 'ghost' | 'secondary' | 'primary'
  size?: 'sm' | 'md'
  ref?: Ref<HTMLButtonElement>
}

const VARIANTS = {
  ghost: 'text-ink-soft hover:bg-line hover:text-ink active:bg-line-strong',
  secondary: 'border border-line-strong bg-surface text-ink hover:bg-canvas active:bg-line',
  primary: 'bg-brand text-white hover:bg-brand-strong active:bg-brand-strong',
}

const SIZES = {
  md: 'size-11 sm:size-10',
  sm: 'size-11 sm:size-8',
}

export function IconButton({
  label,
  icon,
  variant = 'ghost',
  size = 'md',
  className,
  type = 'button',
  ref,
  ...rest
}: IconButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-control transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...rest}
    >
      <span aria-hidden="true" className="inline-flex items-center justify-center [&>svg]:size-5">
        {icon}
      </span>
    </button>
  )
}
