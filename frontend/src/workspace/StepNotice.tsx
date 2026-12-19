import { Button, Notice } from '../ui'
import type { StepStatus } from './stepStatus'
import { stepById, type StepId } from './steps'

interface StepNoticeProps {
  status: StepStatus
  onGoTo: (id: StepId) => void
}

/**
 * Shown above a step that is locked: what is missing and a button to the step that fixes it. (A locked
 * step normally sends you to the step that holds it up, so this is only seen for a moment, or where a
 * page shows a locked step on its own.)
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
      {status.reason}. This step opens as soon as that one is complete.
    </Notice>
  )
}
