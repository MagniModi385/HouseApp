import { cn } from './cn'

/** A grey placeholder shaped like the content that is on its way. Size it with classes. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      data-testid="skeleton"
      className={cn('animate-pulse rounded-control bg-line motion-reduce:animate-none', className)}
    />
  )
}
