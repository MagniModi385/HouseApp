import { CircleCheck, CircleExclamationPoint, Info, X } from 'lucide-react'
import { useEffect } from 'react'

import { useUiStore, type Toast, type ToastTone } from '../store/uiStore'
import { cn, IconButton } from '../ui'

const TONES: Record<ToastTone, { Icon: typeof Info; accent: string; icon: string }> = {
  error: { Icon: CircleExclamationPoint, accent: 'border-l-bad', icon: 'text-bad' },
  success: { Icon: CircleCheck, accent: 'border-l-ok', icon: 'text-ok' },
  info: { Icon: Info, accent: 'border-l-brand', icon: 'text-brand' },
}

// Good news and plain information go away on their own; a problem stays until it is dismissed.
const AUTO_DISMISS_MS = 6000

function ToastItem({ toast }: { toast: Toast }) {
  const dismissToast = useUiStore((state) => state.dismissToast)
  const { Icon, accent, icon } = TONES[toast.tone]

  useEffect(() => {
    if (toast.tone === 'error') return
    const timer = setTimeout(() => dismissToast(toast.id), AUTO_DISMISS_MS)
    return () => clearTimeout(timer)
  }, [toast.id, toast.tone, dismissToast])

  return (
    <div
      role="alert"
      className={cn(
        'pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-card border border-line border-l-4 bg-surface p-3 pr-1',
        accent,
      )}
    >
      <Icon aria-hidden="true" className={cn('mt-0.5 size-5 shrink-0', icon)} />
      <div className="min-w-0 flex-1">
        <p className="text-body font-medium text-ink">{toast.message}</p>
        {toast.fix && <p className="mt-0.5 text-small text-ink-soft">{toast.fix}</p>}
      </div>
      <IconButton
        label="Dismiss notification"
        icon={<X />}
        size="sm"
        onClick={() => dismissToast(toast.id)}
      />
    </div>
  )
}

export function ToastHost() {
  const toasts = useUiStore((state) => state.toasts)

  if (toasts.length === 0) return null

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4 max-lg:bottom-28"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} />
      ))}
    </div>
  )
}
