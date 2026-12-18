import { Check, Circle, Lock, TriangleExclamationPoint } from 'lucide-react'

import { cn } from '../ui'
import type { StepState } from './stepStatus'

/** The little symbol for a step: a check, a warning, a lock or an empty ring. Always with words nearby. */
export function StepStatusIcon({ state, current }: { state: StepState; current?: boolean }) {
  const common = 'size-5 shrink-0'
  if (state === 'done') {
    return (
      <span aria-hidden="true" className={cn(common, 'inline-flex items-center justify-center rounded-full bg-ok text-white')}>
        <Check className="size-3.5" strokeWidth={3} />
      </span>
    )
  }
  if (state === 'attention') {
    return <TriangleExclamationPoint aria-hidden="true" className={cn(common, 'text-warn')} />
  }
  if (state === 'locked') {
    return <Lock aria-hidden="true" className={cn(common, 'p-0.5 text-ink-faint')} />
  }
  return <Circle aria-hidden="true" className={cn(common, current ? 'text-brand' : 'text-ink-faint')} />
}
