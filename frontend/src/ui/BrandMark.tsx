import { House } from 'lucide-react'

import { cn } from './cn'

/** The product's logo (the name is in `brand.ts`): a house on a solid blue square. */
export function BrandMark({ className, large }: { className?: string; large?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex items-center justify-center rounded-control bg-brand text-white',
        large ? 'size-12 rounded-card' : 'size-8',
        className,
      )}
    >
      <House className={large ? 'size-7' : 'size-5'} />
    </span>
  )
}
