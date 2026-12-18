import { Button, Notice } from '../ui'
import type { StepStatus } from './stepStatus'
import { stepById, type StepId } from './steps'

interface StepNoticeProps {
  status: StepStatus
  onGoTo: (id: StepId) => void
}

/**
 * Shown above a step that is locked: what is missing and a button to the step that fixes it. The
 * step below it still works; this is guidance, not a wall.
 */
export function StepNotice({ status, onGoTo }: StepNoticeProps) {
  if (status.state !== 'locked' || !status.reason) return null
  const fix = status.fix ? stepById(status.fix) : null
  return (
    <Notice
      tone="warn"
      title="This step is not ready yet"
      action={
        fix && (
          <Button size="sm" onClick={() => onGoTo(fix.id)}>
            Go to step {fix.number}: {fix.label}
          </Button>
        )
      }
    >
      {status.reason}. You can look around, but there is nothing to work on until it is done.
    </Notice>
  )
}
