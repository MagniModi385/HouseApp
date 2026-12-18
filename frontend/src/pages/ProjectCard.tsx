import { Copy, EllipsisVertical, House, Pencil, Trash } from 'lucide-react'
import { Link } from 'react-router-dom'

import type { Project } from '../api/projects'
import { Badge, Card, cn, IconButton, Menu, Skeleton } from '../ui'
import { projectHeadline, stepsDone, STEPS, useProjectOverview } from '../workspace'

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

interface ProjectCardProps {
  project: Project
  onRename: (project: Project) => void
  onDuplicate: (project: Project) => void
  onDelete: (project: Project) => void
}

/** One project on the dashboard: a thumbnail, the name as the link, progress and a menu of actions. */
export function ProjectCard({ project, onRename, onDuplicate, onDelete }: ProjectCardProps) {
  const overview = useProjectOverview(project)
  const done = stepsDone(overview.statuses)
  const headline = projectHeadline(overview.statuses)
  const photos = overview.images ?? []
  const cover = photos.find((p) => p.side === 'front' && p.status.startsWith('accepted')) ?? photos[0]

  return (
    <Card as="li" className="group relative flex flex-col transition-colors focus-within:border-brand hover:border-line-strong">
      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-t-card border-b border-line bg-brand-tint">
        {cover ? (
          <img
            src={cover.urls.thumb}
            alt=""
            loading="lazy"
            className="size-full object-cover"
          />
        ) : (
          <div aria-hidden="true" className="flex size-full items-center justify-center text-brand/60">
            <House className="size-14" strokeWidth={1.5} />
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-heading">
              <Link
                to={`/projects/${project.id}`}
                className="rounded-sm text-ink after:absolute after:inset-0 after:content-[''] hover:underline"
              >
                {project.name}
              </Link>
            </h2>
            <p className="text-small text-ink-soft">Edited {formatDate(project.updated_at)}</p>
          </div>
          <Menu
            label={`Actions for ${project.name}`}
            className="z-10 -mt-1 -mr-2"
            items={[
              { label: 'Rename', icon: <Pencil />, onSelect: () => onRename(project) },
              { label: 'Duplicate', icon: <Copy />, onSelect: () => onDuplicate(project) },
              { label: 'Delete', icon: <Trash />, tone: 'danger', onSelect: () => onDelete(project) },
            ]}
            trigger={(props) => (
              <IconButton
                {...props}
                label={`More actions for ${project.name}`}
                icon={<EllipsisVertical />}
                size="sm"
              />
            )}
          />
        </div>

        <div className="mt-auto space-y-2">
          {overview.ready ? (
            <>
              <div
                role="progressbar"
                aria-label={`Progress on ${project.name}`}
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
            </>
          ) : (
            <>
              <Skeleton className="h-2 w-full rounded-full" />
              <Skeleton className="h-5 w-32" />
            </>
          )}
        </div>
      </div>
    </Card>
  )
}
