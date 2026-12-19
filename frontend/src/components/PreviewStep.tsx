import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, ImageOff, Palette, RefreshCw, Wand2 } from 'lucide-react'
import { useContext, useState, type ReactNode } from 'react'

import { listImages } from '../api/images'
import { listVariants } from '../api/materials'
import type { Project } from '../api/projects'
import { listPreviews, requestPreviews, type Light, type PhotoPreview } from '../api/renders'
import { errorCode } from '../lib/apiError'
import { SIDE_NAMES } from '../lib/materials'
import { showErrorToast } from '../lib/toastError'
import { Badge, Button, Card, CardBody, EmptyState, Field, Notice, SegmentedControl, Select, Skeleton, Spinner } from '../ui'
import { SplitWorkspace, useReportSaveState, useSelectedDesign, WorkspaceContext } from '../workspace'
import { BeforeAfter } from './BeforeAfter'
import { PhotoFrame } from './PhotoFrame'

const WARNINGS: Record<string, string> = {
  REGION_NOT_RENDERED: 'A part has no scale yet, so it is not shown in the preview. Measure its wall in step 4.',
}
const GENERIC_WARNING = 'Part of this preview may not be right.'

type View = 'slide' | 'side'

const LIGHTS: { value: Light; label: string }[] = [
  { value: 'left', label: 'The left' },
  { value: 'right', label: 'The right' },
]
const VIEWS: { value: View; label: string }[] = [
  { value: 'slide', label: 'Slide' },
  { value: 'side', label: 'Side by side' },
]

const titleOf = (item: PhotoPreview) => (item.side ? (SIDE_NAMES[item.side] ?? item.side) : item.filename)
const inProgress = (item: PhotoPreview) => item.render?.status === 'queued' || item.render?.status === 'running'

/** Tells the header the preview is old. Only mounted while it is, so the header says nothing otherwise. */
function ReportStale() {
  useReportSaveState('stale', 'Preview needs updating')
  return null
}

function statusBadge(item: PhotoPreview): ReactNode {
  const render = item.render
  if (!item.has_materials) return <Badge>No materials yet</Badge>
  if (!render) return <Badge>Not made yet</Badge>
  if (inProgress(item)) return <Badge tone="brand">Making it</Badge>
  if (render.status === 'failed') return <Badge tone="bad">Failed</Badge>
  if (render.stale) return <Badge tone="warn">Needs updating</Badge>
  return <Badge tone="ok">Ready</Badge>
}

/** One photo, big: the slider (or the two side by side) when there is a preview, and the plain photo with what to do otherwise. */
function BigPhoto({ item, view, aspect }: { item: PhotoPreview; view: View; aspect: number | undefined }) {
  const workspace = useContext(WorkspaceContext)
  const render = item.render
  const title = titleOf(item)

  const plain = (message: ReactNode) => (
    <div className="space-y-3">
      <PhotoFrame aspect={aspect ?? 4 / 3}>
        <img src={item.original_url} alt="Your photo" className="absolute inset-0 size-full object-fill" />
      </PhotoFrame>
      {message}
    </div>
  )

  let body: ReactNode
  if (!item.has_materials) {
    body = plain(
      <Notice
        tone="info"
        action={
          workspace && (
            <Button size="sm" icon={<Palette className="size-4" />} onClick={() => workspace.goToStep('materials')}>
              Go to step 5: Choose materials
            </Button>
          )
        }
      >
        Choose a material for a part of this photo in step 5 to see a preview.
      </Notice>,
    )
  } else if (!render) {
    body = plain(<p className="text-body text-ink-soft">No preview yet.</p>)
  } else if (inProgress(item)) {
    body = (
      <div className="space-y-3">
        <PhotoFrame aspect={aspect ?? 4 / 3}>
          <img src={item.original_url} alt="Your photo" className="absolute inset-0 size-full object-fill opacity-60" />
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="inline-flex items-center gap-2 rounded-full bg-surface px-4 py-2 text-body font-medium text-ink">
              <Spinner size="sm" />
              Drawing the new materials on your photo…
            </span>
          </div>
        </PhotoFrame>
      </div>
    )
  } else if (render.status === 'failed') {
    body = plain(
      <Notice tone="bad" role="alert" title="The preview could not be made">
        {render.error_code === 'NOTHING_TO_RENDER' ? 'No part of this photo has a material.' : 'Try again.'}
      </Notice>,
    )
  } else if (render.url) {
    body =
      view === 'slide' ? (
        <BeforeAfter before={item.original_url} after={render.url} aspect={aspect} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <figure className="space-y-1">
            <img src={item.original_url} alt="Your photo" className="w-full rounded-card border border-line" />
            <figcaption className="text-small text-ink-soft">Your photo</figcaption>
          </figure>
          <figure className="space-y-1">
            <img src={render.url} alt="Preview" className="w-full rounded-card border border-line" />
            <figcaption className="text-small text-ink-soft">Preview</figcaption>
          </figure>
        </div>
      )
  } else {
    body = plain(null)
  }

  return (
    <article aria-label={title} className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-heading text-ink">{title}</h3>
        {render?.stale && <Badge tone="warn">Out of date</Badge>}
      </div>
      {body}
    </article>
  )
}

function LoadingState() {
  return (
    <SplitWorkspace
      photo={<Skeleton className="aspect-[4/3] w-full" />}
      panel={
        <div className="space-y-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      }
    />
  )
}

export function PreviewStep({ project }: { project: Project }) {
  const queryClient = useQueryClient()
  const workspace = useContext(WorkspaceContext)
  const variants = useQuery({ queryKey: ['variants', project.id], queryFn: () => listVariants(project.id) })
  const images = useQuery({ queryKey: ['images', project.id], queryFn: () => listImages(project.id) })
  // The design in use is shared with the header's switcher.
  const { designs, designId, setDesignId } = useSelectedDesign(project.id)
  const [light, setLight] = useState<Light>('left')
  const [view, setView] = useState<View>('slide')
  const [shownId, setShownId] = useState<string | null>(null)

  const previews = useQuery({
    queryKey: ['previews', designId, light, project.version],
    queryFn: () => listPreviews(designId as string, light),
    enabled: designId != null,
    // while a picture is being made, look again every couple of seconds
    refetchInterval: (query) => (query.state.data?.some(inProgress) ? 2000 : false),
  })

  const make = useMutation({
    mutationFn: () => requestPreviews(designId as string, light),
    onSuccess: (data) => queryClient.setQueryData(['previews', designId, light, project.version], data),
    onError: (e) => showErrorToast(errorCode(e)),
  })

  if (variants.isPending || (workspace == null && designs === undefined)) return <LoadingState />
  if (variants.isError) {
    return (
      <Notice
        tone="bad"
        role="alert"
        title="The designs could not be loaded"
        action={
          <Button size="sm" onClick={() => void variants.refetch()}>
            Try again
          </Button>
        }
      >
        Try again in a moment.
      </Notice>
    )
  }
  if (!designId) {
    return (
      <EmptyState
        icon={<Palette />}
        title="No design yet"
        action={
          workspace && (
            <Button variant="primary" onClick={() => workspace.goToStep('materials')}>
              Go to step 5: Choose materials
            </Button>
          )
        }
      >
        Make a design and choose materials in step 5 first.
      </EmptyState>
    )
  }

  const items = previews.data ?? []
  const shown = items.find((i) => i.image_id === shownId) ?? items[0]
  const anyWork = items.some((p) => p.has_materials)
  const anyOld = items.some((p) => p.has_materials && (!p.render || p.render.stale || p.render.status === 'failed'))
  const anyStale = items.some((p) => p.render?.stale)
  const working = items.some(inProgress)
  const busy = make.isPending || working
  const several = items.length > 1

  const warnings = items.flatMap((item) =>
    item.render?.status === 'succeeded'
      ? [...new Set(item.render.warnings.map((w) => w.code))].map((code) => ({
          key: `${item.image_id}-${code}`,
          photo: titleOf(item),
          text: WARNINGS[code] ?? GENERIC_WARNING,
        }))
      : [],
  )

  const makeButton = (
    <Button
      variant="primary"
      size="lg"
      fullWidth
      icon={anyStale ? <RefreshCw className="size-4" /> : <Wand2 className="size-4" />}
      loading={make.isPending}
      disabled={!anyWork || busy || (!anyOld && items.length > 0)}
      onClick={() => make.mutate()}
    >
      {anyStale ? 'Update preview' : 'Make preview'}
    </Button>
  )

  const dims = images.data?.find((i) => i.id === shown?.image_id)
  const aspect = dims ? dims.width / dims.height : undefined

  const photo = previews.isPending ? (
    <Skeleton className="aspect-[4/3] w-full" />
  ) : shown ? (
    <BigPhoto
      key={`${shown.image_id}-${light}`}
      item={shown}
      view={view}
      aspect={aspect}
    />
  ) : (
    <EmptyState as="h3" icon={<ImageOff />} title="No photo yet">
      Add a photo in step 2 first.
    </EmptyState>
  )

  const panel = (
    <div className="space-y-4">
      {anyStale && <ReportStale />}
      <Card>
        <CardBody className="space-y-4">
          <Field label="Design in use">
            <Select value={designId} onChange={(e) => setDesignId(e.target.value)}>
              {(designs ?? []).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </Select>
          </Field>

          <div className="space-y-1.5">
            <p className="text-label font-medium text-ink">Light comes from</p>
            <SegmentedControl label="Light comes from" options={LIGHTS} value={light} onChange={setLight} fullWidth />
          </div>

          <div className="space-y-1.5">
            <p className="text-label font-medium text-ink">Show the photo and the preview</p>
            <SegmentedControl label="How to compare" options={VIEWS} value={view} onChange={setView} fullWidth />
          </div>

          {anyStale ? (
            <Notice tone="warn" title="The preview is out of date" action={makeButton}>
              Your materials changed after it was made. Update it to see the latest.
            </Notice>
          ) : (
            makeButton
          )}

          {busy && (
            <p role="status" className="flex items-center gap-2 text-body text-ink-soft">
              <Spinner size="sm" />
              Making the preview…
            </p>
          )}
        </CardBody>
      </Card>

      {several && (
        <section aria-label="Photos" className="space-y-2">
          <h3 className="text-heading text-ink">Photos</h3>
          <ul className="space-y-2">
            {items.map((item) => {
              const on = item.image_id === shown?.image_id
              return (
                <li key={item.image_id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => setShownId(item.image_id)}
                    className={
                      'flex min-h-11 w-full items-center gap-3 rounded-card border p-2 text-left transition-colors ' +
                      (on ? 'border-brand bg-brand-tint' : 'border-line bg-surface hover:border-line-strong')
                    }
                  >
                    <img src={item.original_url} alt="" className="size-14 shrink-0 rounded-control object-cover" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-body font-medium text-ink">{titleOf(item)}</span>
                      <span className="mt-0.5 block">{statusBadge(item)}</span>
                    </span>
                    {on && <Camera aria-hidden="true" className="size-4 shrink-0 text-brand" />}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {warnings.length > 0 && (
        <Notice tone="warn" title="Things to know about this preview">
          <ul className="space-y-1">
            {warnings.map((w) => (
              <li key={w.key}>
                {several && <span className="font-medium text-ink">{w.photo}: </span>}
                <span>{w.text}</span>
              </li>
            ))}
          </ul>
        </Notice>
      )}

      <p className="text-small text-ink-soft">
        Your own photos with the new materials drawn on. It is a preview, not a photograph: the real colours and finish
        will differ a little.
      </p>
    </div>
  )

  return (
    <section aria-label="Preview">
      <SplitWorkspace photo={photo} panel={panel} photoLabel="Before and after" panelLabel="Preview settings" />
    </section>
  )
}
