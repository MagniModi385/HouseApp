import type { ReactNode } from 'react'

import { cn } from '../ui'

interface SplitWorkspaceProps {
  /** The photo (with its overlays). Left, about 60 percent, on a wide screen; on top on a phone. */
  photo: ReactNode
  /** The controls and results. Right on a wide screen; under the photo on a phone. */
  panel: ReactNode
  /** Above both: a photo switcher, a toolbar, a notice. Optional. */
  header?: ReactNode
  /** Names the photo area for screen readers. When given it becomes a landmark. */
  photoLabel?: string
  /** Names the panel for screen readers. When given it becomes a landmark. */
  panelLabel?: string
  /**
   * Keep the photo in view while the panel scrolls (wide screens only). On by default. Turn it off
   * when the photo is not much taller than the panel.
   */
  stickyPhoto?: boolean
  className?: string
}

/**
 * The layout of steps 3 to 6: the house on one side, what you do about it on the other.
 * It reacts to the room it is given (not the window), so it also works next to the step rail.
 */
export function SplitWorkspace({
  photo,
  panel,
  header,
  photoLabel,
  panelLabel,
  stickyPhoto = true,
  className,
}: SplitWorkspaceProps) {
  const PhotoTag = photoLabel ? 'section' : 'div'
  const PanelTag = panelLabel ? 'section' : 'div'
  return (
    <div className={cn('@container space-y-4', className)}>
      {header && <div>{header}</div>}
      <div className="grid gap-4 @4xl:grid-cols-[minmax(0,3fr)_minmax(20rem,2fr)] @4xl:items-start @4xl:gap-6">
        <PhotoTag
          aria-label={photoLabel}
          className={cn(
            'min-w-0',
            stickyPhoto &&
              '@4xl:sticky @4xl:top-[calc(var(--app-bar-h)+var(--ws-header-h)+1rem)]',
          )}
        >
          {photo}
        </PhotoTag>
        <PanelTag aria-label={panelLabel} className="min-w-0 space-y-4">
          {panel}
        </PanelTag>
      </div>
    </div>
  )
}
