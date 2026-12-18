import type { ReactNode } from 'react'

import { cn } from '../ui'

interface PhotoFrameProps {
  /** Width divided by height of the photo. */
  aspect: number
  children: ReactNode
  className?: string
}

/**
 * A box with the photo's own proportions. It fills the column but never grows taller than the
 * window (minus the bars), so a tall photo is seen whole instead of running off the screen.
 */
export function PhotoFrame({ aspect, children, className }: PhotoFrameProps) {
  const safe = Number.isFinite(aspect) && aspect > 0 ? aspect : 4 / 3
  return (
    <div
      className={cn('relative mx-auto overflow-hidden rounded-card border border-line bg-canvas select-none', className)}
      style={{ aspectRatio: String(safe), width: `min(100%, calc((100dvh - 15rem) * ${safe}))` }}
    >
      {children}
    </div>
  )
}
