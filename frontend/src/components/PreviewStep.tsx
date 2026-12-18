import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { listVariants } from '../api/materials'
import type { Project } from '../api/projects'
import { listPreviews, requestPreviews, type Light, type PhotoPreview } from '../api/renders'
import { errorCode } from '../lib/apiError'
import { showErrorToast } from '../lib/toastError'
import { BeforeAfter } from './BeforeAfter'
import { inputClass, primaryButtonClass, secondaryButtonClass } from './FormField'

const SIDE_NAMES: Record<string, string> = { front: 'Front', left: 'Left side', right: 'Right side', rear: 'Back' }

const WARNINGS: Record<string, string> = {
  REGION_NOT_RENDERED: 'A part has no scale yet, so it is not shown in the preview. Measure its wall in step 4.',
}

type View = 'slide' | 'side'

function Photo({ item, view }: { item: PhotoPreview; view: View }) {
  const render = item.render
  const title = item.side ? (SIDE_NAMES[item.side] ?? item.side) : item.filename

  return (
    <article aria-label={title} className="space-y-3 rounded border border-slate-300 bg-white p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        {render?.stale && (
          <span className="rounded border border-amber-700 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">
            Out of date
          </span>
        )}
      </div>

      {!item.has_materials && (
        <p className="text-sm text-slate-700">Choose a material for a part of this photo in step 5 to see a preview.</p>
      )}

      {item.has_materials && !render && <p className="text-sm text-slate-700">No preview yet.</p>}

      {render && (render.status === 'queued' || render.status === 'running') && (
        <p role="status" className="text-sm text-slate-700">
          Making the preview…
        </p>
      )}

      {render?.status === 'failed' && (
        <p role="alert" className="text-sm text-red-800">
          The preview could not be made
          {render.error_code === 'NOTHING_TO_RENDER' ? ': no part of this photo has a material.' : '. Try again.'}
        </p>
      )}

      {render?.status === 'succeeded' && render.url && (
        <>
          {view === 'slide' ? (
            <BeforeAfter before={item.original_url} after={render.url} />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <figure>
                <img src={item.original_url} alt="Your photo" className="w-full rounded border border-slate-300" />
                <figcaption className="text-xs text-slate-600">Your photo</figcaption>
              </figure>
              <figure>
                <img src={render.url} alt="Preview" className="w-full rounded border border-slate-300" />
                <figcaption className="text-xs text-slate-600">Preview</figcaption>
              </figure>
            </div>
          )}
          {render.warnings.length > 0 && (
            <ul className="space-y-1">
              {[...new Set(render.warnings.map((w) => w.code))].map((code) => (
                <li key={code} className="text-sm text-amber-900">
                  {WARNINGS[code] ?? code}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </article>
  )
}

export function PreviewStep({ project }: { project: Project }) {
  const queryClient = useQueryClient()
  const variants = useQuery({ queryKey: ['variants', project.id], queryFn: () => listVariants(project.id) })
  const [picked, setPicked] = useState<string | null>(null)
  const [light, setLight] = useState<Light>('left')
  const [view, setView] = useState<View>('slide')

  const variantId =
    picked && variants.data?.some((v) => v.id === picked) ? picked : (variants.data?.[0]?.id ?? null)

  const previews = useQuery({
    queryKey: ['previews', variantId, light, project.version],
    queryFn: () => listPreviews(variantId as string, light),
    enabled: variantId != null,
    // while a picture is being made, look again every couple of seconds
    refetchInterval: (query) =>
      query.state.data?.some((p) => p.render && (p.render.status === 'queued' || p.render.status === 'running'))
        ? 2000
        : false,
  })

  const make = useMutation({
    mutationFn: () => requestPreviews(variantId as string, light),
    onSuccess: (data) => queryClient.setQueryData(['previews', variantId, light, project.version], data),
    onError: (e) => showErrorToast(errorCode(e)),
  })

  if (variants.isPending) return <p className="text-slate-600">Loading…</p>
  if (variants.isError) return <p className="text-red-800">The designs could not be loaded. Try again in a moment.</p>
  if (!variantId) {
    return <p className="text-sm text-slate-700">Make a design and choose materials in step 5 first.</p>
  }

  const items = previews.data ?? []
  const anyWork = items.some((p) => p.has_materials)
  const anyOld = items.some((p) => p.has_materials && (!p.render || p.render.stale || p.render.status === 'failed'))
  const busy = make.isPending || items.some((p) => p.render && (p.render.status === 'queued' || p.render.status === 'running'))

  return (
    <section aria-label="Preview" className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Preview</h2>
        <p className="text-sm text-slate-600">
          Your own photos with the new materials drawn on. It is a preview, not a photograph: the real colours and
          finish will differ a little.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-4">
        <div>
          <label htmlFor="preview-design" className="mb-1 block text-sm font-medium text-slate-800">
            Design
          </label>
          <select
            id="preview-design"
            className={`${inputClass} w-56`}
            value={variantId}
            onChange={(e) => setPicked(e.target.value)}
          >
            {variants.data.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="preview-light" className="mb-1 block text-sm font-medium text-slate-800">
            Light comes from
          </label>
          <select
            id="preview-light"
            className={`${inputClass} w-40`}
            value={light}
            onChange={(e) => setLight(e.target.value as Light)}
          >
            <option value="left">The left</option>
            <option value="right">The right</option>
          </select>
        </div>
        <div role="group" aria-label="How to compare" className="flex gap-2">
          <button
            type="button"
            aria-pressed={view === 'slide'}
            className={view === 'slide' ? primaryButtonClass : secondaryButtonClass}
            onClick={() => setView('slide')}
          >
            Slide
          </button>
          <button
            type="button"
            aria-pressed={view === 'side'}
            className={view === 'side' ? primaryButtonClass : secondaryButtonClass}
            onClick={() => setView('side')}
          >
            Side by side
          </button>
        </div>
        <button
          type="button"
          className={primaryButtonClass}
          disabled={!anyWork || busy || (!anyOld && items.length > 0)}
          onClick={() => make.mutate()}
        >
          {items.some((p) => p.render?.stale) ? 'Update preview' : 'Make preview'}
        </button>
      </div>

      {previews.isPending ? (
        <p className="text-slate-600">Loading…</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-slate-700">Add a photo in step 2 first.</p>
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <Photo key={item.image_id} item={item} view={view} />
          ))}
        </div>
      )}
    </section>
  )
}
