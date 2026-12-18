import type { ReactNode } from 'react'

import { cn } from './cn'

interface ContainerProps {
  /** `default` is 1280 px wide, `wide` 1600 px, `narrow` 720 px. */
  width?: 'default' | 'wide' | 'narrow'
  children: ReactNode
  className?: string
}

const WIDTHS = {
  default: 'max-w-[1280px]',
  wide: 'max-w-[1600px]',
  narrow: 'max-w-[720px]',
}

/** Centres page content and sets the side padding (16 px on a phone, 24, then 32). */
export function Container({ width = 'default', children, className }: ContainerProps) {
  return (
    <div className={cn('mx-auto w-full px-4 sm:px-6 lg:px-8', WIDTHS[width], className)}>{children}</div>
  )
}
