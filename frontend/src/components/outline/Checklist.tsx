import { Check, Circle } from 'lucide-react'

import { Card, CardBody, cn } from '../../ui'

export interface OutlineCounts {
  walls: number
  windows: number
  doors: number
}

interface ChecklistProps {
  counts: OutlineCounts
  /** A wall outline is saved, and nothing is waiting to be saved. */
  ready: boolean
}

function Line({ done, optional, children }: { done: boolean; optional?: boolean; children: string }) {
  return (
    <li className="flex items-start gap-2">
      {done ? (
        <Check aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ok" strokeWidth={3} />
      ) : (
        <Circle aria-hidden="true" className={cn('mt-0.5 size-5 shrink-0', optional ? 'text-line-strong' : 'text-ink-faint')} />
      )}
      <span className={cn(done ? 'text-ink-soft' : 'text-ink')}>
        <span className="sr-only">{done ? 'Done: ' : 'Still to do: '}</span>
        {children}
      </span>
    </li>
  )
}

/** Three lines that say where you are: the wall, the windows and doors, then Save and Next. */
export function Checklist({ counts, ready }: ChecklistProps) {
  return (
    <Card as="section" aria-label="What to do">
      <CardBody className="space-y-3 sm:py-4">
        <ol className="space-y-2 text-body">
          <Line done={counts.walls > 0}>1. Trace the whole wall (needed)</Line>
          <Line done={counts.windows + counts.doors > 0} optional>
            2. Trace each window and door (optional, they are taken off the wall)
          </Line>
          <Line done={ready}>3. Press Save, then Next</Line>
        </ol>
        <p className="text-small text-ink-soft">
          Walls {counts.walls}, Windows {counts.windows}, Doors {counts.doors}
        </p>
        {ready && (
          <p className="rounded-control bg-ok-tint px-3 py-2 text-body text-ink">
            Your wall is saved. You are ready to go on: press Next.
          </p>
        )}
      </CardBody>
    </Card>
  )
}
