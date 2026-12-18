import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'

import { cn } from './cn'
import { IconButton } from './IconButton'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function focusable(root: ParentNode | null): HTMLElement[] {
  if (!root) return []
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (node) => !node.hasAttribute('hidden') && node.getAttribute('aria-hidden') !== 'true',
  )
}

export interface DialogProps {
  open: boolean
  onClose: () => void
  title: string
  description?: ReactNode
  children?: ReactNode
  /** Buttons along the bottom. */
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg'
  /** What gets the keyboard focus when the dialog opens. Default: the first field or button inside. */
  initialFocusRef?: RefObject<HTMLElement | null>
  /** Set to false to stop Escape and a click outside from closing it (for example while saving). */
  dismissible?: boolean
}

const SIZES = { sm: 'sm:max-w-sm', md: 'sm:max-w-md', lg: 'sm:max-w-2xl' }

/**
 * A modal dialog. It traps the keyboard focus, closes on Escape, and gives the focus back to what
 * had it before (usually the button that opened it).
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  initialFocusRef,
  dismissible = true,
}: DialogProps) {
  const titleId = useId()
  const descriptionId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const footerRef = useRef<HTMLDivElement>(null)
  // Keep the latest callbacks without re-running the focus effect on every render.
  const onCloseRef = useRef(onClose)
  const dismissibleRef = useRef(dismissible)
  useEffect(() => {
    onCloseRef.current = onClose
    dismissibleRef.current = dismissible
  })

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const panel = panelRef.current
    const first =
      initialFocusRef?.current ??
      focusable(bodyRef.current)[0] ??
      focusable(footerRef.current)[0] ??
      focusable(panel)[0] ??
      panel
    first?.focus()

    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && dismissibleRef.current) {
        event.stopPropagation()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const nodes = focusable(panelRef.current)
      if (nodes.length === 0) {
        event.preventDefault()
        return
      }
      const firstNode = nodes[0]
      const lastNode = nodes[nodes.length - 1]
      const active = document.activeElement
      if (event.shiftKey && (active === firstNode || !panelRef.current?.contains(active))) {
        event.preventDefault()
        lastNode.focus()
      } else if (!event.shiftKey && (active === lastNode || !panelRef.current?.contains(active))) {
        event.preventDefault()
        firstNode.focus()
      }
    }
    function onFocusIn(event: FocusEvent) {
      if (panelRef.current && event.target instanceof Node && !panelRef.current.contains(event.target)) {
        focusable(panelRef.current)[0]?.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('focusin', onFocusIn)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('focusin', onFocusIn)
      document.body.style.overflow = overflow
      if (previous && previous.isConnected) previous.focus()
    }
  }, [open, initialFocusRef])

  if (!open) return null

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div
        aria-hidden="true"
        data-testid="dialog-backdrop"
        className="absolute inset-0 bg-ink/50"
        onMouseDown={() => {
          if (dismissible) onClose()
        }}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={cn(
          'relative flex max-h-[92dvh] w-full flex-col rounded-t-card border border-line bg-surface sm:rounded-card',
          SIZES[size],
        )}
      >
        <div className="flex items-start justify-between gap-3 px-4 pt-4 sm:px-6 sm:pt-5">
          <div className="min-w-0">
            <h2 id={titleId} className="text-title text-ink">
              {title}
            </h2>
            {description && (
              <p id={descriptionId} className="mt-1 text-body text-ink-soft">
                {description}
              </p>
            )}
          </div>
          {dismissible && (
            <IconButton label="Close" icon={<X />} onClick={onClose} className="-mt-1 -mr-2" />
          )}
        </div>
        {children && (
          <div ref={bodyRef} className="overflow-y-auto px-4 py-4 sm:px-6">
            {children}
          </div>
        )}
        {footer && (
          <div
            ref={footerRef}
            className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-4 py-3 sm:px-6"
          >
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
