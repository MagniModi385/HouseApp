import { useQuery } from '@tanstack/react-query'
import { FolderX } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { getProject, type Project } from '../api/projects'
import { EstimateStep } from '../components/EstimateStep'
import { GeometryEditor } from '../components/GeometryEditor'
import { MaterialsStep } from '../components/MaterialsStep'
import { PreviewStep } from '../components/PreviewStep'
import { ReportStep } from '../components/ReportStep'
import { UploadStep } from '../components/UploadStep'
import { buttonClass, cn, Container, EmptyState, Skeleton, useDocumentTitle, useMediaQuery } from '../ui'
import {
  DEFAULT_STEP,
  DetailsStep,
  isStepId,
  StepNotice,
  StepRail,
  stepById,
  STEPS,
  useProjectOverview,
  WorkspaceContext,
  WorkspaceFooter,
  WorkspaceHeader,
  type StepId,
  type WorkspaceValue,
} from '../workspace'

function WorkspaceSkeleton() {
  return (
    <div role="status" aria-label="Loading the project">
      <div className="border-b border-line bg-surface">
        <Container width="wide" className="flex items-center gap-8 py-3">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="hidden h-10 w-32 md:block" />
          <Skeleton className="hidden h-10 w-32 md:block" />
        </Container>
      </div>
      <Container width="wide" className="py-6">
        <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
          <div className="hidden space-y-2 lg:block">
            {STEPS.map((step) => (
              <Skeleton key={step.id} className="h-11 w-full" />
            ))}
          </div>
          <div className="space-y-4">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-64 w-full" />
          </div>
        </div>
      </Container>
    </div>
  )
}

function StepContent({ step, project }: { step: StepId; project: Project }) {
  switch (step) {
    case 'upload':
      return <UploadStep projectId={project.id} />
    case 'regions':
    case 'measure':
      return <GeometryEditor key={step} project={project} mode={step} />
    case 'materials':
      return <MaterialsStep project={project} />
    case 'preview':
      return <PreviewStep project={project} />
    case 'estimate':
      return <EstimateStep project={project} />
    case 'report':
      return <ReportStep project={project} />
    default:
      return <DetailsStep project={project} />
  }
}

function Workspace({ project }: { project: Project }) {
  const [params, setParams] = useSearchParams()
  const stepParam = params.get('step')
  const step: StepId = isStepId(stepParam) ? stepParam : DEFAULT_STEP
  const overview = useProjectOverview(project, params.get('design'))
  const desktop = useMediaQuery('(min-width: 1024px)')
  const titleRef = useRef<HTMLHeadingElement>(null)
  const shownStep = useRef(step)

  const statuses = overview.statuses

  // Nothing opens before the step in front of it is complete: asking for a locked step goes to the
  // step that is holding it back instead.
  const goToStep = useCallback(
    (wanted: StepId, replace = false) => {
      let id = wanted
      for (let hops = 0; hops < STEPS.length && statuses[id].state === 'locked' && statuses[id].fix; hops++) {
        id = statuses[id].fix as StepId
      }
      setParams(
        (current) => {
          const next = new URLSearchParams(current)
          if (id === DEFAULT_STEP) next.delete('step')
          else next.set('step', id)
          return next
        },
        { replace },
      )
    },
    [setParams, statuses],
  )

  // The same when the address asks for a locked step (a link, the Back button, a typed address).
  const isLocked = statuses[step].state === 'locked'
  useEffect(() => {
    if (isLocked) goToStep(step, true)
  }, [isLocked, step, goToStep])

  const setDesignId = useCallback(
    (id: string) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current)
          next.set('design', id)
          return next
        },
        { replace: true },
      ),
    [setParams],
  )

  // A new step starts at the top, and a keyboard or screen-reader user lands on its title.
  useEffect(() => {
    if (shownStep.current === step) return
    shownStep.current = step
    window.scrollTo({ top: 0 })
    titleRef.current?.focus({ preventScroll: true })
  }, [step])

  const info = stepById(step)
  useDocumentTitle(`${info.label} · ${project.name}`)

  const value = useMemo<WorkspaceValue>(
    () => ({ project, step, goToStep, overview, setDesignId }),
    [project, step, goToStep, overview, setDesignId],
  )

  return (
    <WorkspaceContext value={value}>
      <WorkspaceHeader project={project} overview={overview} onDesignChange={setDesignId} step={step} />

      <Container width="wide" className={cn('py-4 sm:py-6', !desktop && 'pb-44')}>
        <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
          {desktop && (
            <aside className="lg:sticky lg:top-[calc(var(--app-bar-h)+var(--ws-header-h)+1.5rem)] lg:self-start">
              <StepRail statuses={overview.statuses} current={step} onSelect={goToStep} />
            </aside>
          )}

          <div className="min-w-0">
            <div className="mb-4">
              <p className="text-label text-ink-soft">
                Step {info.number} of {STEPS.length}
              </p>
              <h2 ref={titleRef} tabIndex={-1} className="text-display text-ink outline-none">
                {info.label}
              </h2>
              <p className="mt-0.5 text-body text-ink-soft">{info.summary}</p>
            </div>

            <div className="mb-4 empty:hidden">
              <StepNotice status={overview.statuses[step]} onGoTo={goToStep} />
            </div>

            <StepContent step={step} project={project} />

            <WorkspaceFooter
              current={step}
              statuses={overview.statuses}
              onSelect={goToStep}
              compact={!desktop}
            />
          </div>
        </div>
      </Container>
    </WorkspaceContext>
  )
}

export function ProjectPage() {
  const { projectId = '' } = useParams()
  const project = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => getProject(projectId),
  })

  useDocumentTitle(project.data ? undefined : project.isError ? 'Project not found' : 'Opening project')

  if (project.isPending) return <WorkspaceSkeleton />
  if (project.isError || !project.data) {
    return (
      <Container width="narrow" className="py-10">
        <EmptyState
          as="h1"
          icon={<FolderX />}
          title="Project not found"
          action={
            <Link className={buttonClass({ variant: 'primary' })} to="/">
              Back to your projects
            </Link>
          }
        >
          It may have been deleted.
        </EmptyState>
      </Container>
    )
  }

  return <Workspace project={project.data} />
}
