import { ArrowRight, House } from 'lucide-react'
import { Link } from 'react-router-dom'

import type { Project } from '../../api/projects'
import { Badge, buttonClass, Card, cn, Skeleton } from '../../ui'
import { nextStepToDo, projectHeadline, stepById, stepsDone, STEPS, useProjectOverview } from '../../workspace'

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

/**
 * "Continue" on the signed-in home: the latest project, how far it has got and a button that opens it
 * on the step that still needs the person. It reads the same overview as the project cards below.
 */
export function ContinueCard({ project }: { project: Project }) {
  const overview = useProjectOverview(project)
  const done = stepsDone(overview.statuses)
  const headline = projectHeadline(overview.statuses)
  const next = overview.ready ? nextStepToDo(overview.statuses) : null
  const photos = overview.images ?? []
  const cover = photos.find((p) => p.side === 'front' && p.status.startsWith('accepted')) ?? photos[0]
  const to = next && next !== 'details' ? `/projects/${project.id}?step=${next}` : `/projects/${project.id}`

  return (
    <Card as="section" aria-labelledby="home-continue" className="overflow-hidden sm:flex">
      <div className="relative aspect-[16/9] w-full shrink-0 overflow-hidden border-b border-line bg-brand-tint sm:aspect-auto sm:min-h-52 sm:w-72 sm:border-r sm:border-b-0 lg:w-96">
        {cover ? (
          <img src={cover.urls.thumb} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
        ) : (
          <div aria-hidden="true" className="flex size-full min-h-32 items-center justify-center text-brand/60">
            <House className="size-14" strokeWidth={1.5} />
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-4 p-4 sm:p-6">
        <div>
          <p className="text-label font-semibold tracking-wide text-brand-strong uppercase">Continue</p>
          <h2 id="home-continue" className="mt-1 text-title break-words text-ink">
            {project.name}
          </h2>
          <p className="text-small text-ink-soft">Edited {formatDate(project.updated_at)}</p>
        </div>

        <div className="space-y-2">
          {overview.ready ? (
            <>
              <div
                role="progressbar"
                aria-label="Progress so far"
                aria-valuemin={0}
                aria-valuemax={STEPS.length}
                aria-valuenow={done}
                aria-valuetext={`${done} of ${STEPS.length} steps done`}
                className="h-2 overflow-hidden rounded-full bg-line"
              >
                <div
                  className={cn('h-full rounded-full', done === STEPS.length ? 'bg-ok' : 'bg-brand')}
                  style={{ width: `${(done / STEPS.length) * 100}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-small text-ink-soft tabular-nums">
                  {done} of {STEPS.length} steps done
                </span>
                <Badge tone={headline.tone}>{headline.text}</Badge>
              </div>
              <p className="text-body text-ink-soft">
                {next
                  ? `Next: step ${stepById(next).number}, ${stepById(next).label}.`
                  : 'Every step is done. Open it to change anything.'}
              </p>
            </>
          ) : (
            <>
              <Skeleton className="h-2 w-full rounded-full" />
              <Skeleton className="h-5 w-40" />
            </>
          )}
        </div>

        <div className="mt-auto">
          <Link to={to} className={buttonClass({ variant: 'primary', className: 'max-sm:w-full' })}>
            Continue where you left off
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </div>
    </Card>
  )
}
