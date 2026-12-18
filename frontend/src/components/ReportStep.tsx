import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, FilePlus, RefreshCw } from 'lucide-react'
import { useContext, useEffect, useRef } from 'react'

import type { Variant } from '../api/materials'
import type { Project } from '../api/projects'
import { listReports, makeReport, type Report } from '../api/reports'
import { getErrorCopy } from '../i18n/errors'
import { errorCode } from '../lib/apiError'
import { Badge, Button, Card, CardBody, CardHeader, Notice, Skeleton, Spinner, type SaveStateValue } from '../ui'
import { useReportSaveState, WorkspaceContext, type ProjectOverview } from '../workspace'
import { DesignGate } from './DesignGate'
import { ReportContents } from './report/ReportContents'
import { ReportList } from './report/ReportList'

const working = (r: Report) => r.status === 'queued' || r.status === 'running'

/** The header's save indicator for this screen, rendered only once there is something to say. */
function ReportSaveState({ state, label }: { state: SaveStateValue; label: string }) {
  useReportSaveState(state, label)
  return null
}

type Freshness = { label: string; tone: 'ok' | 'warn' | 'neutral' }

/** Whether the preview and the estimate will be reused or made again. Unknown (not loaded) leaves the line out. */
function freshness(overview: ProjectOverview): { preview?: Freshness; estimate?: Freshness } {
  const out: { preview?: Freshness; estimate?: Freshness } = {}
  if (overview.estimate === null) out.estimate = { label: 'Will be worked out', tone: 'neutral' }
  else if (overview.estimate) {
    out.estimate = overview.estimate.stale
      ? { label: 'Will be refreshed', tone: 'warn' }
      : { label: 'Up to date', tone: 'ok' }
  }
  if (overview.previews) {
    const made = overview.previews.filter((p) => p.render?.status === 'succeeded')
    if (made.length === 0) out.preview = { label: 'Will be made', tone: 'neutral' }
    else
      out.preview = made.some((p) => p.render?.stale)
        ? { label: 'Will be refreshed', tone: 'warn' }
        : { label: 'Up to date', tone: 'ok' }
  }
  return out
}

function Readiness({ preview, estimate }: { preview?: Freshness; estimate?: Freshness }) {
  const rows = [
    ['Preview', preview],
    ['Estimate', estimate],
  ] as const
  if (!preview && !estimate) return null
  return (
    <div>
      <p className="text-label text-ink-soft">Before it is made</p>
      <ul className="mt-1 divide-y divide-line text-body">
        {rows.map(
          ([name, state]) =>
            state && (
              <li key={name} className="flex items-center justify-between gap-3 py-2">
                <span className="text-ink">{name}</span>
                <Badge
                  tone={state.tone}
                  icon={state.tone === 'ok' ? <Check aria-hidden="true" /> : state.tone === 'warn' ? <RefreshCw aria-hidden="true" /> : undefined}
                >
                  {state.label}
                </Badge>
              </li>
            ),
        )}
      </ul>
    </div>
  )
}

function ReportBody({ project, design, designs }: { project: Project; design: Variant; designs: Variant[] }) {
  const queryClient = useQueryClient()
  const overview = useContext(WorkspaceContext)?.overview

  const reports = useQuery({
    queryKey: ['reports', project.id],
    queryFn: () => listReports(project.id),
    refetchInterval: (query) => (query.state.data?.some(working) ? 2000 : false),
  })

  const make = useMutation({
    mutationFn: () => makeReport(design.id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['reports', project.id] }),
  })

  const list = [...(reports.data ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))
  const inProgress = list.find(working)
  const busy = make.isPending || list.some((r) => r.variant_id === design.id && working(r))
  const latestHere = list.find((r) => r.variant_id === design.id)
  const lastFailed = !busy && latestHere?.status === 'failed' ? latestHere : undefined
  const made = list.some((r) => r.variant_id === design.id && r.status === 'succeeded')
  const ready = overview ? freshness(overview) : {}

  // The report job refreshes the preview and the estimate first: when it ends, look at them again.
  const isWorking = inProgress !== undefined
  const wasWorking = useRef(false)
  useEffect(() => {
    if (wasWorking.current && !isWorking) {
      void queryClient.invalidateQueries({ queryKey: ['previews'] })
      void queryClient.invalidateQueries({ queryKey: ['estimate'] })
    }
    wasWorking.current = isWorking
  }, [isWorking, queryClient])

  const saveState: SaveStateValue | null = make.isError || lastFailed ? 'failed' : busy || inProgress ? 'saving' : made ? 'saved' : null
  const saveLabel = make.isError || lastFailed ? 'Report could not be made' : busy || inProgress ? 'Making the report…' : 'Report is ready'

  const failure = lastFailed ? getErrorCopy(lastFailed.error_code ?? 'REPORT_FAILED') : null

  return (
    <>
      {saveState && <ReportSaveState state={saveState} label={saveLabel} />}

      <div className="grid gap-4 @4xl:grid-cols-[minmax(0,1fr)_24rem] @4xl:items-start">
        <Card className="@4xl:col-start-2 @4xl:row-start-1">
          <CardHeader
            as="h3"
            title={`Report for ${design.name}`}
            description={
              designs.length > 1
                ? 'To make one for another design, change it in the bar above.'
                : 'Photos, parts, measurements, what to buy and the cost.'
            }
          />
          <CardBody className="space-y-4">
            <Readiness preview={ready.preview} estimate={ready.estimate} />

            {(busy || inProgress) && (
              <div role="status" className="flex gap-3 rounded-card border border-brand/30 bg-brand-tint p-3 sm:p-4">
                <Spinner className="mt-0.5 shrink-0 text-brand" />
                <div className="min-w-0 text-body">
                  <p className="font-semibold text-ink">Making the report…</p>
                  <p className="text-small text-ink-soft">
                    {inProgress && inProgress.variant_id !== design.id
                      ? `A report for ${inProgress.variant_name} is also being made. `
                      : ''}
                    This can take a minute. You can leave this page; the report will be in the list when it is done.
                  </p>
                </div>
              </div>
            )}

            {lastFailed && failure && (
              <Notice tone="bad" role="alert" title="The last report could not be made">
                {failure.message} {failure.fix}
              </Notice>
            )}

            {make.isError && (
              <Notice tone="bad" role="alert" title="The report could not be started">
                {getErrorCopy(errorCode(make.error)).message} {getErrorCopy(errorCode(make.error)).fix}
              </Notice>
            )}

            <Button
              variant="primary"
              size="lg"
              fullWidth
              icon={<FilePlus />}
              loading={make.isPending}
              disabled={busy}
              onClick={() => make.mutate()}
            >
              Make a report
            </Button>
            <p className="text-small text-ink-soft">
              Previews and estimates that are behind your latest choices are refreshed first, so this can take a minute.
            </p>
          </CardBody>
        </Card>

        <div className="@4xl:col-start-1 @4xl:row-start-1">
          <ReportContents />
        </div>
      </div>

      <ReportList
        reports={reports.isPending ? undefined : list}
        error={
          reports.isError && (
            <Notice
              tone="bad"
              role="alert"
              title="Your reports could not be loaded"
              action={
                <Button size="sm" loading={reports.isFetching} onClick={() => void reports.refetch()}>
                  Try again
                </Button>
              }
            >
              Check your connection and try again in a moment.
            </Notice>
          )
        }
      />
    </>
  )
}

function ReportSkeleton() {
  return (
    <div className="grid gap-4 @4xl:grid-cols-[minmax(0,1fr)_24rem]">
      <Skeleton className="h-72 w-full rounded-card @4xl:col-start-2 @4xl:row-start-1" />
      <Skeleton className="h-72 w-full rounded-card @4xl:col-start-1 @4xl:row-start-1" />
    </div>
  )
}

export function ReportStep({ project }: { project: Project }) {
  return (
    <section aria-label="Report" className="@container space-y-6">
      <DesignGate
        projectId={project.id}
        skeleton={<ReportSkeleton />}
        emptyTitle="Nothing to put in a report yet"
        what="report"
      >
        {(design, designs) => <ReportBody key={design.id} project={project} design={design} designs={designs} />}
      </DesignGate>
    </section>
  )
}
