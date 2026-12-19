import { cn } from '../../ui'
import { SIX_STEPS } from './homeContent'

/**
 * The six steps in order. `full` is the landing page (a card each, with a sentence); `compact` is the
 * strip on the signed-in home (the number, an icon and the name).
 */
export function HowItWorks({ variant = 'full' }: { variant?: 'full' | 'compact' }) {
  const compact = variant === 'compact'
  return (
    <ol
      aria-label="How it works"
      className={cn(
        'grid gap-3',
        compact ? 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-6' : 'sm:grid-cols-2 lg:grid-cols-3 lg:gap-4',
      )}
    >
      {SIX_STEPS.map((step, index) => {
        const Icon = step.icon
        return (
          <li
            key={step.title}
            className={cn(
              'flex rounded-card border border-line bg-surface',
              compact ? 'items-center gap-3 p-3' : 'gap-4 p-4 sm:p-5',
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'flex shrink-0 items-center justify-center rounded-full bg-brand-tint text-brand',
                compact ? 'size-9 [&>svg]:size-4' : 'size-11 [&>svg]:size-5',
              )}
            >
              <Icon />
            </span>
            <div className="min-w-0">
              <p className={cn('text-ink', compact ? 'text-small font-medium' : 'text-heading')}>
                <span className="text-ink-soft tabular-nums">{index + 1}. </span>
                {step.title}
              </p>
              {!compact && <p className="mt-1 text-body text-ink-soft">{step.text}</p>}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
