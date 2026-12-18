import { ChevronDown, Lightbulb } from 'lucide-react'

import { Card } from '../../ui'

/** Hints that most people only need once, folded away so they do not crowd the panel. */
export function OutlineTips() {
  return (
    <Card as="section" aria-label="Tips">
      <details className="group">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-card px-4 py-3 text-heading text-ink select-none sm:px-6 [&::-webkit-details-marker]:hidden">
          <Lightbulb aria-hidden="true" className="size-5 text-brand" />
          Tips for outlining
          <ChevronDown
            aria-hidden="true"
            className="ml-auto size-5 text-ink-soft transition-transform group-open:rotate-180"
          />
        </summary>
        <ul className="list-disc space-y-1.5 px-4 pb-4 pl-9 text-small text-ink-soft sm:px-6 sm:pl-11">
          <li>Outline the wall first, then the windows and doors on it.</li>
          <li>Zoom in with the scroll wheel or by pinching, and drag the photo with the hand tool.</li>
          <li>Drag the white dots to change a shape. Click a small circle on a side to add a dot.</li>
          <li>Double-click a dot, or press and hold on a phone, to remove it.</li>
          <li>Press Enter to finish a drawing, Escape to stop, Ctrl+Z to undo.</li>
          <li>Trees, cars and poles in front of the wall: outline them as in front, so the new colour goes behind them.</li>
        </ul>
      </details>
    </Card>
  )
}
