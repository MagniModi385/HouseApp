import { cn } from './cn'

/** The look of a text box (border, colours, text), without its size. */
export const controlBoxClass = cn(
  'w-full rounded-control border border-ink-faint bg-surface text-body text-ink',
  'placeholder:text-ink-faint',
  'disabled:cursor-not-allowed disabled:border-line disabled:bg-canvas disabled:text-ink-faint',
  'aria-[invalid=true]:border-bad aria-[invalid=true]:bg-bad-tint',
)

/** Class strings shared by the controls (and by the old `inputClass` in components/FormField). */
export const controlClass = cn(controlBoxClass, 'min-h-11 px-3 py-2 sm:min-h-10')

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

const buttonBase =
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-control font-medium whitespace-nowrap select-none transition-colors disabled:cursor-not-allowed disabled:opacity-50'

const buttonVariants: Record<ButtonVariant, string> = {
  primary: 'bg-brand text-white hover:bg-brand-strong active:bg-brand-strong',
  secondary:
    'border border-line-strong bg-surface text-ink hover:bg-canvas active:bg-line',
  ghost: 'text-ink-soft hover:bg-line hover:text-ink active:bg-line-strong',
  danger: 'bg-bad text-white hover:bg-bad-strong active:bg-bad-strong',
}

const buttonSizes: Record<ButtonSize, string> = {
  sm: 'min-h-11 px-3 text-small sm:min-h-8',
  md: 'min-h-11 px-4 text-body sm:min-h-10',
  lg: 'min-h-12 px-5 text-body',
}

/** The class string of a button, for links that should look like one. */
export function buttonClass(options: {
  variant?: ButtonVariant
  size?: ButtonSize
  fullWidth?: boolean
  className?: string
} = {}): string {
  const { variant = 'secondary', size = 'md', fullWidth, className } = options
  return cn(
    buttonBase,
    buttonVariants[variant],
    buttonSizes[size],
    fullWidth && 'w-full',
    className,
  )
}
