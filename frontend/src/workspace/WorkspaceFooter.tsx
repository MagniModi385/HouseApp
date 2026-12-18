import { ArrowLeft, ArrowRight, Check, Lock, TriangleExclamationPoint } from 'lucide-react'
import { Link } from 'react-router-dom'

import { buttonClass, cn, Button } from '../ui'
import { stateWords, whyLocked, type StepStatus } from './stepStatus'
import { useSaveState } from './useSaveState'
import { STEPS, stepById, type StepId } from './steps'

const DOT = {
  done: 'border-ok bg-ok text-white',
  attention: 'border-warn bg-warn-tint text-warn',
  locked: 'border-line-strong bg-canvas text-ink-faint',
  todo: 'border-line-strong bg-surface text-ink-soft',
}

interface WorkspaceFooterProps {
  current: StepId
  statuses: Record<StepId, StepStatus>
  onSelect: (id: StepId) => void
  /** On a phone the footer is a bar fixed to the bottom with the eight steps as dots. */
  compact: boolean
}

/**
 * "Back" and "Next: <step>", in the same place on every step. On a phone it also carries the
 * eight-dot step bar (each dot is a button named like the rail's: "5. Choose materials").
 */
export function WorkspaceFooter({ current, statuses, onSelect, compact }: WorkspaceFooterProps) {
  const index = STEPS.findIndex((step) => step.id === current)
  const previous = index > 0 ? STEPS[index - 1] : null
  const next = index < STEPS.length - 1 ? STEPS[index + 1] : null
  const info = stepById(current)
  const { state: saveState } = useSaveState()

  // Nothing opens until this step is complete: say what is missing instead of a button that does nothing.
  const unsaved = saveState === 'unsaved' && (current === 'regions' || current === 'measure')
  const lockedReason = next ? whyLocked(statuses, next.id) : null
  const stopped = Boolean(next) && (unsaved || lockedReason != null)
  const hint = unsaved
    ? 'You have changes that are not saved yet. Press Save first.'
    : lockedReason
      ? `To go on: ${lockedReason.charAt(0).toLowerCase()}${lockedReason.slice(1)}`
      : current === 'regions' && statuses.regions.state === 'done'
        ? 'A wall is outlined. Add the windows and doors as well if you like, then press Next.'
        : current === 'measure' && statuses.measure.state === 'done'
          ? 'Your walls are measured. Press Next.'
          : null

  const buttons = (
    <div className="space-y-2">
      {hint && (
        <p
          id="step-hint"
          aria-live="polite"
          className={cn('text-small', stopped ? 'text-warn' : 'text-ink-soft')}
        >
          {hint}
        </p>
      )}
      <div className="flex items-center justify-between gap-3">
      <Button
        icon={<ArrowLeft className="size-4" />}
        onClick={() => previous && onSelect(previous.id)}
        disabled={!previous}
      >
        Back
      </Button>
      {next ? (
        <Button
          variant="primary"
          iconAfter={<ArrowRight className="size-4" />}
          onClick={() => onSelect(next.id)}
          disabled={stopped}
          aria-describedby={hint ? 'step-hint' : undefined}
          className={compact ? 'min-w-0 flex-1' : undefined}
        >
          Next: {next.label}
        </Button>
      ) : (
        <Link to="/" className={cn(buttonClass({ variant: 'primary' }), compact && 'flex-1')}>
          <Check className="size-4" aria-hidden="true" />
          Done: back to your projects
        </Link>
      )}
      </div>
    </div>
  )

  if (!compact) {
    return (
      <div className="sticky bottom-0 z-20 mt-8 -mx-4 border-t border-line bg-canvas px-4 py-3 sm:-mx-6 sm:px-6 lg:mx-0 lg:rounded-card lg:border lg:bg-surface lg:px-4">
        {buttons}
      </div>
    )
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line-strong bg-surface pb-[env(safe-area-inset-bottom)]">
      <nav aria-label="Steps" className="px-2 pt-1">
        <p className="px-2 text-center text-small text-ink-soft">
          Step {info.number} of {STEPS.length}: {info.label}
        </p>
        <ol className="flex justify-between">
          {STEPS.map((step) => {
            const status = statuses[step.id]
            const isCurrent = step.id === current
            return (
              <li key={step.id}>
                <button
                  type="button"
                  onClick={() => onSelect(step.id)}
                  disabled={status.state === 'locked' && !isCurrent}
                  aria-current={isCurrent ? 'step' : undefined}
                  aria-label={`${step.number}. ${step.label}${stateWords(status.state, status.reason)}`}
                  className="flex size-11 items-center justify-center"
                >
                  <span
                    className={cn(
                      'flex size-8 items-center justify-center rounded-full border text-small font-semibold',
                      isCurrent ? 'border-brand bg-brand text-white' : DOT[status.state],
                    )}
                  >
                    {isCurrent || status.state === 'todo' ? (
                      step.number
                    ) : status.state === 'done' ? (
                      <Check className="size-4" strokeWidth={3} aria-hidden="true" />
                    ) : status.state === 'attention' ? (
                      <TriangleExclamationPoint className="size-4" aria-hidden="true" />
                    ) : (
                      <Lock className="size-3.5" aria-hidden="true" />
                    )}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </nav>
      <div className="px-3 pt-1 pb-2">{buttons}</div>
    </div>
  )
}
