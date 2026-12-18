import { Camera, ImagePlus } from 'lucide-react'
import { useState, type ChangeEvent, type DragEvent } from 'react'

import { SIDE_NAMES, type SideName } from '../../api/images'
import { SIDE_SHORT } from '../../lib/sides'
import { buttonClass, Card, cn, SegmentedControl } from '../../ui'

const PICK_CLASS =
  'cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand'

interface DropZoneProps {
  /** The side the next photos are for; '' means "not sure". */
  side: SideName | ''
  onSideChange: (side: SideName | '') => void
  onFiles: (files: File[]) => void
}

/** The big target: drag photos onto it, choose them, or (on a phone) take one. */
export function DropZone({ side, onSideChange, onFiles }: DropZoneProps) {
  const [dragging, setDragging] = useState(false)

  function onPick(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (files.length > 0) onFiles(files)
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragging(false)
    const files = Array.from(event.dataTransfer.files)
    if (files.length > 0) onFiles(files)
  }

  return (
    <Card as="section" aria-label="Add photos" className="p-4 sm:p-6">
      <div className="mb-5">
        <p className="mb-2 text-label font-medium text-ink">
          Which side of the house is in the photo?
        </p>
        <SegmentedControl
          label="Which side of the house is in the photo?"
          value={side}
          onChange={onSideChange}
          fullWidth
          options={[
            ...SIDE_NAMES.map((name) => ({ value: name, label: SIDE_SHORT[name] })),
            { value: '' as const, label: 'Not sure' },
          ]}
        />
        <p className="mt-2 text-small text-ink-soft">
          This is used for the photos you add next. You can change it on each photo afterwards.
        </p>
      </div>

      <div
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          'rounded-card border-2 border-dashed px-4 py-8 text-center transition-colors sm:px-6 sm:py-10',
          dragging ? 'border-brand bg-brand-tint' : 'border-line-strong bg-canvas',
        )}
      >
        <div
          aria-hidden="true"
          className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-brand-tint text-brand [&>svg]:size-7"
        >
          <ImagePlus />
        </div>
        <p className="text-title text-ink">{dragging ? 'Drop the photos here' : 'Add photos of your house'}</p>
        <p className="mx-auto mt-1 max-w-sm text-body text-ink-soft">
          Drag photos here, or choose them from your phone or computer. You can add several at once.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <label className={cn(buttonClass({ variant: 'primary', size: 'lg' }), PICK_CLASS)}>
            <ImagePlus aria-hidden="true" className="size-5" />
            Choose photos
            <input
              type="file"
              accept="image/*,.heic,.heif"
              multiple
              className="sr-only"
              onChange={onPick}
              aria-label="Choose photos"
            />
          </label>
          <label className={cn(buttonClass({ size: 'lg' }), PICK_CLASS, 'pointer-fine:hidden')}>
            <Camera aria-hidden="true" className="size-5" />
            Take a photo
            <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={onPick} />
          </label>
        </div>
        <p className="mt-4 text-small text-ink-faint">JPEG, PNG, WebP or HEIC photos.</p>
      </div>
    </Card>
  )
}
