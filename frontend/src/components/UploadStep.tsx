import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Images } from 'lucide-react'
import { useState } from 'react'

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
import { errorCode, errorDetails } from '../lib/apiError'
import { prepareImage } from '../lib/prepareImage'
import { SIDE_LABELS, SIDE_SHORT } from '../lib/sides'
import { showErrorToast } from '../lib/toastError'
import { Badge, ConfirmDialog, EmptyState, Notice } from '../ui'
import { DropZone } from './upload/DropZone'
import { PhotoCard, PhotoCardSkeleton, UploadingCard } from './upload/PhotoCard'
import { PhotoTips } from './upload/PhotoTips'

interface InFlight {
  key: string
  name: string
  progress: number
  error: string | null
  details?: Record<string, unknown> | null
}

export function UploadStep({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient()
  const [side, setSide] = useState<SideName | ''>('front')
  const [inFlight, setInFlight] = useState<InFlight[]>([])
  const [toRemove, setToRemove] = useState<ImageItem | null>(null)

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
      update({ error: errorCode(error), details: errorDetails(error) })
    }
  }

  async function onFiles(files: File[]) {
    for (const file of files) {
      await sendOne(file, side || null)
    }
  }

  const photos = images.data ?? []
  const usable = photos.filter((image) => image.status !== 'rejected')
  const covered = new Set(usable.map((image) => image.side).filter(Boolean))
  const missing = SIDE_NAMES.filter((name) => !covered.has(name))
  const hasPhotos = photos.length > 0 || inFlight.length > 0

  return (
    <div className="@container space-y-6">
      <div className="grid gap-4 @3xl:grid-cols-[minmax(0,1fr)_21rem] @3xl:items-start">
        <DropZone side={side} onSideChange={setSide} onFiles={(files) => void onFiles(files)} />
        <PhotoTips />
      </div>

      <section aria-labelledby="your-photos-title" className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h3 id="your-photos-title" className="text-title text-ink">
            Your photos
          </h3>
          {usable.length > 0 && (
            <ul aria-label="Sides covered" className="flex flex-wrap gap-1.5">
              {SIDE_NAMES.map((name) => {
                const has = covered.has(name)
                return (
                  <li key={name}>
                    <Badge tone={has ? 'ok' : 'neutral'} icon={has ? <Check aria-hidden="true" /> : undefined}>
                      {SIDE_SHORT[name]}
                    </Badge>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        {usable.length > 0 && (
          <Notice
            tone={missing.length > 0 ? 'info' : 'ok'}
            title={`${usable.length} usable ${usable.length === 1 ? 'photo' : 'photos'}`}
          >
            {missing.length > 0
              ? `No photo yet for: ${missing.map((m) => SIDE_LABELS[m].toLowerCase()).join(', ')}. You can add them later or say they look the same.`
              : 'Every side has a photo.'}
          </Notice>
        )}

        {images.isPending && (
          <ul aria-busy="true" aria-label="Loading your photos" className="space-y-3">
            <PhotoCardSkeleton />
            <PhotoCardSkeleton />
          </ul>
        )}

        {images.data && !hasPhotos && (
          <EmptyState icon={<Images />} title="No photos yet" as="h3">
            Add your first photo above. One photo of the front is enough to start.
          </EmptyState>
        )}

        {inFlight.length > 0 && (
          <ul aria-label="Uploads" className="space-y-3">
            {inFlight.map((item) => (
              <UploadingCard
                key={item.key}
                name={item.name}
                progress={item.progress}
                error={item.error}
                details={item.details}
                onDismiss={() => setInFlight((items) => items.filter((i) => i.key !== item.key))}
              />
            ))}
          </ul>
        )}

        {photos.length > 0 && (
          <ul aria-label="Photos" className="space-y-3">
            {photos.map((image) => (
              <PhotoCard
                key={image.id}
                image={image}
                onTag={(next) => tag.mutate({ id: image.id, side: next })}
                onRemove={() => setToRemove(image)}
                onRecheck={() => recheck.mutate(image.id)}
                rechecking={recheck.isPending && recheck.variables === image.id}
              />
            ))}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={toRemove !== null}
        title="Remove this photo?"
        confirmLabel="Remove photo"
        cancelLabel="Keep it"
        loading={remove.isPending}
        onCancel={() => setToRemove(null)}
        onConfirm={() => {
          if (!toRemove) return
          remove.mutate(toRemove.id, { onSettled: () => setToRemove(null) })
        }}
      >
        {toRemove?.filename} will be taken out of the project, together with the walls and outlines you drew on
        it and any materials you chose for them.
      </ConfirmDialog>
    </div>
  )
}
