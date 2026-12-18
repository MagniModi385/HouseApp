import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Plus, Trash } from 'lucide-react'
import { useContext } from 'react'

import { getMeasurements, listSides, patchSide } from '../../api/geometry'
import { SIDE_NAMES } from '../../api/images'
import type { Project } from '../../api/projects'
import { errorCode } from '../../lib/apiError'
import { calibrationProblem } from '../../lib/calibration'
import type { CalibrationSpec, EditorPlane, EditorRegion, Reference } from '../../lib/editorState'
import { doorOnWall } from '../../lib/frames'
import { SIDE_LABELS, undecidedSides } from '../../lib/sides'
import { showErrorToast } from '../../lib/toastError'
import { Button, Card, CardBody, EmptyState, Field, Select, Skeleton, cn } from '../../ui'
import { WorkspaceContext } from '../../workspace'
import { MoreOptions } from '../MoreOptions'
import { SidesPanel } from '../SidesPanel'
import { MeasureResult } from './MeasureResult'
import { OtherSides, type SideChange } from './OtherSides'
import { SizeQuestion } from './SizeQuestion'

interface MeasurePanelProps {
  project: Project
  planes: EditorPlane[]
  regions: EditorRegion[]
  selectedPlaneId: string | null
  /** The project version the editor is working from. */
  version: number
  /** Changes on screen that are not saved yet. */
  dirty: boolean
  /** What is missing from the size of the selected wall, after a save was tried. */
  problem: string | null
  marking: boolean
  onSelectPlane: (id: string) => void
  onPatchPlane: (id: string, patch: Partial<EditorPlane>) => void
  onAddWall: () => void
  onDeleteWall: (id: string) => void
  onStartMarking: (axis: Reference['axis'] | 'any') => void
  onCancelMarking: () => void
  onVersion: (version: number) => void
  onReload: () => void
}

/** A small row of walls, only when the photo has more than one. */
function WallPicker({
  planes,
  selectedId,
  onSelect,
}: {
  planes: EditorPlane[]
  selectedId: string | null
  onSelect: (id: string) => void
}) {
  return (
    <ul aria-label="Walls in this photo" className="flex flex-wrap gap-2">
      {planes.map((p) => {
        const sized = Boolean(p.calibration) && !calibrationProblem(p)
        return (
          <li key={p.id}>
            <button
              type="button"
              aria-pressed={p.id === selectedId}
              onClick={() => onSelect(p.id)}
              className={cn(
                'inline-flex min-h-11 items-center gap-2 rounded-control border px-3 text-body font-medium transition-colors',
                p.id === selectedId
                  ? 'border-brand bg-brand-tint text-brand-strong'
                  : 'border-line-strong bg-surface text-ink hover:bg-canvas',
              )}
            >
              {p.name}
              <span className="inline-flex items-center gap-1 text-small font-normal text-ink-soft">
                {sized && <Check aria-hidden="true" className="size-4 text-ok" strokeWidth={3} />}
                {sized ? 'size given' : 'needs a size'}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/** Step 4 in one column: how big is the wall, what that makes, and what to do about the sides without a photo. */
export function MeasurePanel(props: MeasurePanelProps) {
  const { project, planes, regions, selectedPlaneId, version, dirty } = props
  const queryClient = useQueryClient()
  const workspace = useContext(WorkspaceContext)
  const plane = planes.find((p) => p.id === selectedPlaneId) ?? planes[0] ?? null

  const sides = useQuery({ queryKey: ['sides', project.id], queryFn: () => listSides(project.id) })
  const measurements = useQuery({ queryKey: ['measurements', project.id], queryFn: () => getMeasurements(project.id) })

  // Each change needs the version the one before it left, so they go one after the other.
  const sideChange = useMutation({
    mutationFn: async (changes: SideChange[]) => {
      let latest = version
      for (const change of changes) {
        const side = await patchSide(project.id, change.id, latest, change.changes)
        if (side.project_version) latest = side.project_version
      }
      return latest
    },
    onSuccess: (latest) => {
      props.onVersion(latest)
      void queryClient.invalidateQueries({ queryKey: ['sides', project.id] })
      void queryClient.invalidateQueries({ queryKey: ['measurements', project.id] })
    },
    onError: (error) => {
      showErrorToast(errorCode(error))
      props.onReload()
      void queryClient.invalidateQueries({ queryKey: ['sides', project.id] })
    },
  })

  const covered = sides.data ? undecidedSides(sides.data).map((s) => s.name) : []

  return (
    <>
      {planes.length > 1 && <WallPicker planes={planes} selectedId={plane?.id ?? null} onSelect={props.onSelectPlane} />}

      {plane ? (
        <SizeQuestion
          key={plane.id}
          plane={plane}
          door={doorOnWall(regions, plane)}
          units={project.display_units}
          marking={props.marking}
          problem={props.problem}
          onChange={(calibration: CalibrationSpec | null) => props.onPatchPlane(plane.id, { calibration })}
          onStartMarking={props.onStartMarking}
          onCancelMarking={props.onCancelMarking}
        />
      ) : (
        <EmptyState
          as="h3"
          title="There is no wall to measure on this photo"
          action={
            workspace && (
              <Button variant="primary" onClick={() => workspace.goToStep('regions')}>
                Go to Outline the parts
              </Button>
            )
          }
        >
          Outline the whole wall first. It appears here by itself, ready to measure.
        </EmptyState>
      )}

      <MeasureResult data={measurements.data} units={project.display_units} stale={dirty} coveredSides={covered} />

      {sides.data && (
        <OtherSides sides={sides.data} busy={sideChange.isPending} onApply={(changes) => sideChange.mutate(changes)} />
      )}

      <Card as="section" aria-label="More about measuring">
        <CardBody className="sm:py-2">
          <MoreOptions label="More options">
            {plane && (
              <Field label="Which side of the house is this wall?">
                <Select
                  value={plane.side ?? ''}
                  onChange={(e) => props.onPatchPlane(plane.id, { side: e.target.value || null })}
                >
                  <option value="">Choose a side</option>
                  {SIDE_NAMES.map((s) => (
                    <option key={s} value={s}>
                      {SIDE_LABELS[s]}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" icon={<Plus className="size-4" />} onClick={props.onAddWall}>
                Add another wall
              </Button>
              {plane && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-bad! hover:bg-bad-tint! hover:text-bad-strong!"
                  icon={<Trash className="size-4" />}
                  onClick={() => props.onDeleteWall(plane.id)}
                >
                  Delete this wall frame
                </Button>
              )}
            </div>
            <div className="border-t border-line pt-3">
              {sides.data ? (
                <SidesPanel
                  sides={sides.data}
                  units={project.display_units}
                  busy={sideChange.isPending}
                  onChange={(id, changes) => sideChange.mutate([{ id, changes }])}
                />
              ) : (
                <div aria-busy="true" className="space-y-3">
                  <Skeleton className="h-24 w-full" />
                </div>
              )}
            </div>
          </MoreOptions>
        </CardBody>
      </Card>
    </>
  )
}
