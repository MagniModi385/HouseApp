import { ChevronsLeftRight } from 'lucide-react'
import { useState } from 'react'

import { PhotoFrame } from './PhotoFrame'

interface Props {
  before: string
  after: string
  beforeLabel?: string
  afterLabel?: string
  /** Width divided by height of the photo, when known. Otherwise it is measured as the photo loads. */
  aspect?: number
}

/**
 * The photo and its preview in one frame. Drag anywhere on it, or use the arrow keys on the slider,
 * to see more of either. The slider is a real range input laid over the picture, so the keyboard and
 * screen readers get it for free.
 */
export function BeforeAfter({ before, after, beforeLabel = 'Your photo', afterLabel = 'Preview', aspect }: Props) {
  const [split, setSplit] = useState(50) // how much of the photo shows, from the left
  const [measured, setMeasured] = useState<number | null>(null)

  return (
    <PhotoFrame aspect={aspect ?? measured ?? 4 / 3}>
      <img src={after} alt={afterLabel} className="absolute inset-0 block size-full object-fill" draggable={false} />
      <img
        src={before}
        alt={beforeLabel}
        className="absolute inset-0 block size-full object-fill"
        style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
        draggable={false}
        onLoad={(e) => {
          const { naturalWidth, naturalHeight } = e.currentTarget
          if (!aspect && naturalWidth > 0 && naturalHeight > 0) setMeasured(naturalWidth / naturalHeight)
        }}
      />
      <span className="pointer-events-none absolute top-3 left-3 rounded-full bg-ink/85 px-3 py-1 text-label font-medium text-white">
        {beforeLabel}
      </span>
      <span className="pointer-events-none absolute top-3 right-3 rounded-full bg-brand px-3 py-1 text-label font-medium text-white">
        {afterLabel}
      </span>
      <input
        type="range"
        min={0}
        max={100}
        value={split}
        onChange={(e) => setSplit(Number(e.target.value))}
        aria-label="Compare your photo and the preview"
        className="peer absolute inset-0 z-10 size-full cursor-ew-resize opacity-0"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white peer-focus-visible:[&>span]:outline-2 peer-focus-visible:[&>span]:outline-offset-2 peer-focus-visible:[&>span]:outline-ink"
        style={{ left: `${split}%` }}
      >
        <span className="absolute top-1/2 left-1/2 flex size-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-brand text-white">
          <ChevronsLeftRight className="size-5" />
        </span>
      </div>
    </PhotoFrame>
  )
}
