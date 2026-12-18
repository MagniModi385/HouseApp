import {
  CircleCheck,
  CircleExclamationPoint,
  Info,
  TriangleExclamationPoint,
} from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from './cn'

export type NoticeTone = 'info' | 'ok' | 'warn' | 'bad'

interface NoticeProps {
  tone?: NoticeTone
  title?: ReactNode
  children?: ReactNode
  /** A button or link that fixes the problem. */
  action?: ReactNode
  /** Use `alert` for something that just went wrong and `status` for a result. */
  role?: 'alert' | 'status'
  className?: string
}

const TONES: Record<NoticeTone, { box: string; icon: string; Icon: typeof Info }> = {
  info: { box: 'border-brand/30 bg-brand-tint', icon: 'text-brand', Icon: Info },
  ok: { box: 'border-ok/30 bg-ok-tint', icon: 'text-ok', Icon: CircleCheck },
  warn: { box: 'border-warn/30 bg-warn-tint', icon: 'text-warn', Icon: TriangleExclamationPoint },
  bad: { box: 'border-bad/30 bg-bad-tint', icon: 'text-bad', Icon: CircleExclamationPoint },
}

/** A message that stays on the page: what happened, what it means, and how to fix it. */
export function Notice({ tone = 'info', title, children, action, role, className }: NoticeProps) {
  const { box, icon, Icon } = TONES[tone]
  return (
    <div
      role={role}
      className={cn('flex gap-3 rounded-card border p-3 text-body text-ink sm:p-4', box, className)}
    >
      <Icon aria-hidden="true" className={cn('mt-0.5 size-5 shrink-0', icon)} />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && (
          <div className={cn('text-ink-soft [&_a]:underline', title ? 'mt-0.5' : '')}>{children}</div>
        )}
        {action && <div className="mt-2 flex flex-wrap gap-2">{action}</div>}
      </div>
    </div>
  )
}
