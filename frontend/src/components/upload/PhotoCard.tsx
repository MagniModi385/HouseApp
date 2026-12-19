import { CircleCheck, CircleX, Clock, LoaderCircle, RefreshCw, Trash, TriangleExclamationPoint } from 'lucide-react'
import type { ReactNode } from 'react'

import { SIDE_NAMES, type ImageItem, type SideName } from '../../api/images'
import { getErrorCopy, type ErrorDetails } from '../../i18n/errors'
import { SIDE_SHORT } from '../../lib/sides'
import { Badge, Button, Notice, SegmentedControl, Skeleton } from '../../ui'
import { STATUS_LABELS, STATUS_TONES } from './uploadStatus'

const STATUS_ICONS: Record<ImageItem['status'], ReactNode> = {
  checking: <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" />,
  accepted: <CircleCheck aria-hidden="true" />,
  accepted_with_warnings: <TriangleExclamationPoint aria-hidden="true" />,
  rejected: <CircleX aria-hidden="true" />,
  check_pending: <Clock aria-hidden="true" />,
}

/** The reasons for a verdict, one `Notice` each: what is wrong, and what to do about it. */
function Reasons({ codes, tone }: { codes: string[]; tone: 'bad' | 'warn' }) {
  return (
    <>
      {codes.map((code) => {
        const copy = getErrorCopy(code)
        return (
          <Notice key={code} tone={tone} title={copy.message}>
            {copy.fix}
          </Notice>
        )
      })}
    </>
  )
}

interface PhotoCardProps {
  image: ImageItem
  onTag: (side: SideName | null) => void
  onRemove: () => void
  onRecheck: () => void
  rechecking?: boolean
}

/** One uploaded photo: how it looks, why, which side it shows, and what you can do with it. */
export function PhotoCard({ image, onTag, onRemove, onRecheck, rechecking }: PhotoCardProps) {
  const check = image.check ?? {}
  const pending = image.status === 'check_pending' && check.pending_reason ? [check.pending_reason] : []
  return (
    <li className="overflow-hidden rounded-card border border-line bg-surface sm:flex">
      <img
        src={image.urls.thumb}
        alt={image.filename}
        className="aspect-video w-full bg-line object-cover sm:aspect-auto sm:min-h-44 sm:w-52 sm:shrink-0"
      />
      <div className="min-w-0 flex-1 space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="min-w-0 truncate text-heading text-ink">{image.filename}</span>
          <Badge tone={STATUS_TONES[image.status]} icon={STATUS_ICONS[image.status]}>
            {STATUS_LABELS[image.status]}
          </Badge>
        </div>

        <Reasons codes={check.rejections ?? []} tone="bad" />
        <Reasons codes={check.warnings ?? []} tone="warn" />
        <Reasons codes={pending} tone="warn" />

        <div className="space-y-1.5">
          <p className="text-label font-medium text-ink">
            Which side is this?
            {!image.side && <span className="ml-2 font-normal text-warn">Side not set</span>}
          </p>
          <SegmentedControl
            label={`Side of the house for ${image.filename}`}
            value={image.side ?? ''}
            onChange={(next) => onTag((next || null) as SideName | null)}
            size="sm"
            fullWidth
            options={SIDE_NAMES.map((name) => ({ value: name, label: SIDE_SHORT[name] }))}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {image.status === 'check_pending' && (
            <Button size="sm" icon={<RefreshCw className="size-4" />} onClick={onRecheck} disabled={rechecking}>
              Check again
            </Button>
          )}
          <Button size="sm" variant="ghost" icon={<Trash className="size-4" />} onClick={onRemove}>
            Remove
          </Button>
        </div>
      </div>
    </li>
  )
}

/** A photo that is on its way up: a placeholder with a progress bar, or what went wrong. */
export function UploadingCard({
  name,
  progress,
  error,
  details,
  onDismiss,
}: {
  name: string
  progress: number
  error: string | null
  details?: ErrorDetails
  onDismiss: () => void
}) {
  const copy = error ? getErrorCopy(error, details) : null
  const percent = Math.round(progress * 100)
  return (
    <li className="overflow-hidden rounded-card border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="min-w-0 truncate text-heading text-ink">{name}</span>
        {!copy && <span className="text-small text-ink-soft">Uploading… {percent}%</span>}
      </div>
      {copy ? (
        <Notice
          tone="bad"
          role="alert"
          title={copy.message}
          className="mt-3"
          action={
            <Button size="sm" onClick={onDismiss}>
              Dismiss
            </Button>
          }
        >
          {copy.fix}
        </Notice>
      ) : (
        <div
          role="progressbar"
          aria-label={`Uploading ${name}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="mt-3 h-2 overflow-hidden rounded-full bg-line"
        >
          <div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${percent}%` }} />
        </div>
      )}
    </li>
  )
}

/** The shape of a photo card, shown while the list loads. */
export function PhotoCardSkeleton() {
  return (
    <li className="overflow-hidden rounded-card border border-line bg-surface sm:flex">
      <Skeleton className="aspect-video w-full rounded-none sm:aspect-auto sm:min-h-44 sm:w-52" />
      <div className="flex-1 space-y-3 p-4">
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-9 w-full" />
      </div>
    </li>
  )
}
