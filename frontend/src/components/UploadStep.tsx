import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ChangeEvent } from 'react'

import {
  SIDE_NAMES,
  deleteImage,
  listImages,
  recheckImage,
  tagImage,
  uploadImage,
  type ImageItem,
  type SideName,
} from '../api/images'
import { getErrorCopy } from '../i18n/errors'
import { errorCode } from '../lib/apiError'
import { prepareImage } from '../lib/prepareImage'
import { showErrorToast } from '../lib/toastError'
import { inputClass, secondaryButtonClass } from './FormField'

const SIDE_LABELS: Record<SideName, string> = {
  front: 'Front',
  left: 'Left side',
  right: 'Right side',
  rear: 'Back',
}

const STATUS_LABELS: Record<ImageItem['status'], string> = {
  checking: 'Checking…',
  accepted: 'Looks good',
  accepted_with_warnings: 'Usable, with notes',
  rejected: "Can't be used",
  check_pending: 'Automatic check delayed',
}

const STATUS_STYLES: Record<ImageItem['status'], string> = {
  checking: 'bg-slate-100 text-slate-800',
  accepted: 'bg-green-100 text-green-900',
  accepted_with_warnings: 'bg-amber-100 text-amber-900',
  rejected: 'bg-red-100 text-red-900',
  check_pending: 'bg-amber-100 text-amber-900',
}

interface InFlight {
  key: string
  name: string
  progress: number
  error: string | null
}

function Notes({ codes, tone }: { codes: string[]; tone: 'problem' | 'note' }) {
  if (codes.length === 0) return null
  return (
    <ul className={tone === 'problem' ? 'text-red-800' : 'text-amber-900'}>
      {codes.map((code) => {
        const copy = getErrorCopy(code)
        return (
          <li key={code} className="text-sm">
            {copy.message} {copy.fix}
          </li>
        )
      })}
    </ul>
  )
}

function ImageCard({
  image,
  onTag,
  onRemove,
  onRecheck,
}: {
  image: ImageItem
  onTag: (side: SideName | null) => void
  onRemove: () => void
  onRecheck: () => void
}) {
  const check = image.check ?? {}
  const pending = check.pending_reason ? [check.pending_reason] : []
  return (
    <li className="flex flex-wrap gap-4 rounded border border-slate-200 bg-white p-3">
      <img
        src={image.urls.thumb}
        alt={image.filename}
        className="h-24 w-32 rounded object-cover"
      />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-sm font-medium text-slate-900">{image.filename}</span>
          <span className={`rounded px-2 py-0.5 text-xs ${STATUS_STYLES[image.status]}`}>
            {STATUS_LABELS[image.status]}
          </span>
        </div>
        <Notes codes={check.rejections ?? []} tone="problem" />
        <Notes codes={check.warnings ?? []} tone="note" />
        {image.status === 'check_pending' && <Notes codes={pending} tone="note" />}
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor={`side-${image.id}`}>
            Side of the house for {image.filename}
          </label>
          <select
            id={`side-${image.id}`}
            value={image.side ?? ''}
            onChange={(e) => onTag((e.target.value || null) as SideName | null)}
            className={`${inputClass} max-w-[11rem] py-1`}
          >
            <option value="">Side not set</option>
            {SIDE_NAMES.map((name) => (
              <option key={name} value={name}>
                {SIDE_LABELS[name]}
              </option>
            ))}
          </select>
          {image.status === 'check_pending' && (
            <button type="button" className={secondaryButtonClass} onClick={onRecheck}>
              Check again
            </button>
          )}
          <button type="button" className={secondaryButtonClass} onClick={onRemove}>
            Remove
          </button>
        </div>
      </div>
    </li>
  )
}

export function UploadStep({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient()
  const [side, setSide] = useState<SideName | ''>('front')
  const [inFlight, setInFlight] = useState<InFlight[]>([])

  const images = useQuery({
    queryKey: ['images', projectId],
    queryFn: () => listImages(projectId),
    // keep looking while the automatic check is running
    refetchInterval: (query) =>
      query.state.data?.some((image) => image.status === 'checking') ? 2000 : false,
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['images', projectId] })
  const onError = (error: unknown) => {
    showErrorToast(errorCode(error))
    void refresh()
  }

  const tag = useMutation({
    mutationFn: (p: { id: string; side: SideName | null }) => tagImage(p.id, p.side),
    onSuccess: () => void refresh(),
    onError,
  })
  const remove = useMutation({
    mutationFn: deleteImage,
    onSuccess: () => void refresh(),
    onError,
  })
  const recheck = useMutation({
    mutationFn: recheckImage,
    onSuccess: () => void refresh(),
    onError,
  })

  async function sendOne(file: File, chosenSide: SideName | null) {
    const key = `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`
    const update = (patch: Partial<InFlight>) =>
      setInFlight((items) => items.map((item) => (item.key === key ? { ...item, ...patch } : item)))
    setInFlight((items) => [...items, { key, name: file.name, progress: 0, error: null }])
    try {
      const prepared = await prepareImage(file)
      await uploadImage(projectId, prepared, file.name, chosenSide, (progress) =>
        update({ progress }),
      )
      setInFlight((items) => items.filter((item) => item.key !== key))
      void refresh()
    } catch (error) {
      update({ error: errorCode(error) })
    }
  }

  async function onPick(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    for (const file of files) {
      await sendOne(file, side || null)
    }
  }

  const usable = (images.data ?? []).filter((image) => image.status !== 'rejected')
  const covered = new Set(usable.map((image) => image.side).filter(Boolean))
  const missing = SIDE_NAMES.filter((name) => !covered.has(name))

  return (
    <div className="space-y-6">
      <div className="rounded border border-blue-200 bg-blue-50 p-4">
        <h2 className="text-lg font-semibold text-slate-900">How to take a good photo</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-800">
          <li>Stand across the road, far enough to fit the whole house in the picture.</li>
          <li>Use daylight, with the sun behind you.</li>
          <li>Hold the phone upright and level.</li>
          <li>Take one photo of each side: front, left, right and back.</li>
        </ul>
      </div>

      <div className="max-w-md space-y-3">
        <div>
          <label htmlFor="upload-side" className="block text-sm font-medium text-slate-800">
            Which side of the house is in the photo?
          </label>
          <select
            id="upload-side"
            value={side}
            onChange={(e) => setSide(e.target.value as SideName | '')}
            className={inputClass}
          >
            {SIDE_NAMES.map((name) => (
              <option key={name} value={name}>
                {SIDE_LABELS[name]}
              </option>
            ))}
            <option value="">Not sure</option>
          </select>
        </div>
        <div className="flex flex-wrap gap-3">
          <label className="cursor-pointer rounded bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800">
            Take a photo
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={onPick}
            />
          </label>
          <label className="cursor-pointer rounded border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 hover:bg-slate-100">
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
        </div>
      </div>

      {inFlight.length > 0 && (
        <ul aria-label="Uploads" className="space-y-2">
          {inFlight.map((item) => {
            const copy = item.error ? getErrorCopy(item.error) : null
            return (
              <li key={item.key} className="rounded border border-slate-200 bg-white p-3 text-sm">
                <span className="font-medium">{item.name}</span>{' '}
                {copy ? (
                  <span role="alert" className="text-red-800">
                    {copy.message} {copy.fix}
                  </span>
                ) : (
                  <span className="text-slate-700">Uploading… {Math.round(item.progress * 100)}%</span>
                )}
                {copy && (
                  <button
                    type="button"
                    className={`${secondaryButtonClass} ml-3`}
                    onClick={() =>
                      setInFlight((items) => items.filter((i) => i.key !== item.key))
                    }
                  >
                    Dismiss
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {images.isPending && <p className="text-slate-600">Loading…</p>}
      {images.data && images.data.length === 0 && inFlight.length === 0 && (
        <p className="text-slate-600">No photos yet. Add your first one above.</p>
      )}

      <ul aria-label="Photos" className="space-y-3">
        {images.data?.map((image) => (
          <ImageCard
            key={image.id}
            image={image}
            onTag={(next) => tag.mutate({ id: image.id, side: next })}
            onRemove={() => remove.mutate(image.id)}
            onRecheck={() => recheck.mutate(image.id)}
          />
        ))}
      </ul>

      {usable.length > 0 && (
        <p className="text-sm text-slate-700">
          {usable.length} usable {usable.length === 1 ? 'photo' : 'photos'}.{' '}
          {missing.length > 0
            ? `No photo yet for: ${missing.map((m) => SIDE_LABELS[m].toLowerCase()).join(', ')}. You can add them later or say they look the same.`
            : 'Every side has a photo.'}{' '}
          The next steps open as they are built.
        </p>
      )}
    </div>
  )
}
