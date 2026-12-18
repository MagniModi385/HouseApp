import type { ImageItem } from '../../api/images'
import { sideLabel } from '../../lib/sides'
import { cn } from '../../ui'

interface PhotoSwitcherProps {
  photos: ImageItem[]
  currentId: string
  onPick: (id: string) => void
}

/** Small photos in a row: pick which one you are working on. Only shown when there are several. */
export function PhotoSwitcher({ photos, currentId, onPick }: PhotoSwitcherProps) {
  return (
    <div role="group" aria-label="Choose the photo" className="flex gap-2 overflow-x-auto pb-1">
      {photos.map((photo, index) => {
        const current = photo.id === currentId
        const side = photo.side ? sideLabel(photo.side) : 'Side not set'
        return (
          <button
            key={photo.id}
            type="button"
            aria-pressed={current}
            aria-label={`Photo ${index + 1}, ${side}`}
            onClick={() => onPick(photo.id)}
            className={cn(
              'flex shrink-0 items-center gap-2 rounded-control border p-1.5 pr-3 text-left transition-colors',
              current ? 'border-brand bg-brand-tint' : 'border-line bg-surface hover:border-line-strong',
            )}
          >
            <img src={photo.urls.thumb} alt="" className="h-11 w-14 rounded-[0.3rem] bg-line object-cover" />
            <span aria-hidden="true" className="text-small leading-tight">
              <span className={cn('block font-medium', current ? 'text-brand-strong' : 'text-ink')}>{side}</span>
              <span className="block max-w-28 truncate text-ink-soft">{photo.filename}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}
