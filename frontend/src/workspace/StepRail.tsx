import { cn } from '../ui'
import { StepStatusIcon } from './StepStatusIcon'
import { stateWords, type StepState, type StepStatus } from './stepStatus'
import { STEP_GROUPS, STEPS, type StepId } from './steps'

interface StepRailProps {
  statuses: Record<StepId, StepStatus>
  current: StepId
  onSelect: (id: StepId) => void
}

const SHOW_REASON: StepState[] = ['attention', 'locked']

/**
 * The vertical list of the eight steps (desktop). Each is a button named "5. Choose materials";
 * a locked step cannot be opened until the step before it is complete (it says which).
 */
export function StepRail({ statuses, current, onSelect }: StepRailProps) {
  return (
    <nav aria-label="Steps" className="space-y-5">
      {STEP_GROUPS.map((group) => (
        <div key={group}>
          <p className="px-3 pb-1 text-label font-medium text-ink-soft">
            {group}
          </p>
          <ol className="space-y-0.5">
            {STEPS.filter((step) => step.group === group).map((step) => {
              const status = statuses[step.id]
              const isCurrent = step.id === current
              const reason = SHOW_REASON.includes(status.state) ? status.reason : undefined
              return (
                <li key={step.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(step.id)}
                    disabled={status.state === 'locked' && !isCurrent}
                    aria-current={isCurrent ? 'step' : undefined}
                    title={reason}
                    className={cn(
                      'flex min-h-11 w-full items-start gap-3 rounded-control px-3 py-2.5 text-left text-body transition-colors',
                      isCurrent
                        ? 'bg-brand-tint font-semibold text-brand-strong'
                        : status.state === 'locked'
                          ? 'cursor-not-allowed font-medium text-ink-faint'
                          : 'font-medium text-ink hover:bg-surface',
                    )}
                  >
                    <span className="mt-0.5">
                      <StepStatusIcon state={status.state} current={isCurrent} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block">
                        {step.number}. {step.label}
                        <span className="sr-only">{stateWords(status.state, reason)}</span>
                      </span>
                      {reason && (
                        <span
                          aria-hidden="true"
                          className={cn(
                            'mt-0.5 block text-small font-normal',
                            status.state === 'attention' ? 'text-warn' : 'text-ink-soft',
                          )}
                        >
                          {reason}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
        </div>
      ))}
    </nav>
  )
}
