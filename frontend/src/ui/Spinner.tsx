import { LoaderCircle } from 'lucide-react'

import { cn } from './cn'

interface SpinnerProps {
  size?: 'sm' | 'md' | 'lg'
  /** When given, the spinner is announced to screen readers with this text. */
  label?: string
  className?: string
}

const SIZES = { sm: 'size-4', md: 'size-5', lg: 'size-8' }

export function Spinner({ size = 'md', label, className }: SpinnerProps) {
  const icon = (
    <LoaderCircle
      aria-hidden="true"
      className={cn('animate-spin text-current', SIZES[size], className)}
    />
  )
  if (!label) return icon
  return (
    <span role="status" className="inline-flex items-center">
      {icon}
      <span className="sr-only">{label}</span>
    </span>
  )
}
