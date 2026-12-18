import { useState } from 'react'

interface Props {
  before: string
  after: string
  beforeLabel?: string
  afterLabel?: string
}

/** The photo and its preview in one frame; drag the handle to see more of either. */
export function BeforeAfter({ before, after, beforeLabel = 'Your photo', afterLabel = 'Preview' }: Props) {
  const [split, setSplit] = useState(50) // how much of the photo shows, from the left

  return (
    <figure className="space-y-2">
      <div className="relative select-none overflow-hidden rounded border border-slate-300 bg-slate-100">
        <img src={after} alt={afterLabel} className="block w-full" draggable={false} />
        <img
          src={before}
          alt={beforeLabel}
          className="absolute inset-0 block h-full w-full"
          style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
          draggable={false}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow"
          style={{ left: `${split}%` }}
        />
        <span className="absolute left-2 top-2 rounded bg-slate-900 px-2 py-0.5 text-xs text-white">
          {beforeLabel}
        </span>
        <span className="absolute right-2 top-2 rounded bg-blue-700 px-2 py-0.5 text-xs text-white">
          {afterLabel}
        </span>
      </div>
      <input
        type="range"
        min={0}
        max={100}
        value={split}
        onChange={(e) => setSplit(Number(e.target.value))}
        aria-label="Compare your photo and the preview"
        className="w-full"
      />
    </figure>
  )
}
