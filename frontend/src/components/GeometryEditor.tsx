import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ImageOff } from 'lucide-react'
import { useCallback, useContext, useEffect, useState } from 'react'

import { getMeasurements, listSides, patchSide, type SideInfo } from '../api/geometry'
import { listImages, type ImageItem } from '../api/images'
import type { Project } from '../api/projects'
import { useAssist } from '../hooks/useAssist'
import { useGeometryEditor } from '../hooks/useGeometryEditor'
import { errorCode } from '../lib/apiError'
import { calibrationProblem } from '../lib/calibration'
import {
  canRedo,
  canUndo,
  defaultCorners,
  isDirty,
  newPlane,
  newRegion,
  type CalibrationSpec,
  type Reference,
  type Snapshot,
} from '../lib/editorState'
import { distance, labelInfo, minPoints, type Point } from '../lib/geometry'
import { showErrorToast } from '../lib/toastError'
import { Button, EmptyState, Skeleton, Tabs, type SaveStateValue } from '../ui'
import { SplitWorkspace, useReportSaveState, WorkspaceContext } from '../workspace'
import { CalibrationPanel } from './CalibrationPanel'
import { MeasurementsPanel } from './MeasurementsPanel'
import { WallsTab } from './measure/WallsTab'
import { AssistCard } from './outline/AssistCard'
import { DrawCard } from './outline/DrawCard'
import { EditorToolbar } from './outline/EditorToolbar'
import { OutlineTips } from './outline/OutlineTips'
import { PartCard } from './outline/PartCard'
import { PhotoSwitcher } from './outline/PhotoSwitcher'
import { PhotoCanvas, type Tool } from './PhotoCanvas'
import { RegionPanel } from './RegionPanel'
import { SidesPanel } from './SidesPanel'

const CLOSE_PX = 6

type MeasureTab = 'walls' | 'scale' | 'sides' | 'results'

/** The shape of the editor, shown while the photos or the saved outlines load. */
function EditorSkeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true">
      <p className="sr-only">{label}</p>
      <SplitWorkspace
        photo={
          <div className="space-y-3">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="aspect-[4/3] w-full" />
          </div>
        }
        panel={
          <>
            <Skeleton className="h-36 w-full" />
            <Skeleton className="h-56 w-full" />
          </>
        }
        stickyPhoto={false}
      />
    </div>
  )
}

export function GeometryEditor({ project, mode }: { project: Project; mode: 'regions' | 'measure' }) {
  const workspace = useContext(WorkspaceContext)
  const images = useQuery({ queryKey: ['images', project.id], queryFn: () => listImages(project.id) })
  const usable = (images.data ?? []).filter((i) => i.status !== 'rejected')
  const [pickedId, setPickedId] = useState<string | null>(null)
  const image = usable.find((i) => i.id === pickedId) ?? usable[0] ?? null

  if (images.isPending) return <EditorSkeleton label="Loading your photos…" />
  if (!image) {
    return (
      <EmptyState
        as="h3"
        icon={<ImageOff />}
        title="There is no photo to work on yet"
        action={
          workspace && (
            <Button variant="primary" onClick={() => workspace.goToStep('upload')}>
              Go to Upload photos
            </Button>
          )
        }
      >
        Add a photo of your house in step 2. Photos the automatic check refused cannot be used.
      </EmptyState>
    )
  }
  // a different photo starts from a clean slate: the body remounts
  return (
    <EditorBody
      key={image.id}
      project={project}
      mode={mode}
      image={image}
      photos={usable}
      onPickPhoto={setPickedId}
    />
  )
}

function EditorBody({
  project,
  mode,
  image,
  photos,
  onPickPhoto,
}: {
  project: Project
  mode: 'regions' | 'measure'
  image: ImageItem
  photos: ImageItem[]
  onPickPhoto: (id: string) => void
}) {
  const queryClient = useQueryClient()

  const refreshMeasurements = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ['measurements', project.id] }),
    [queryClient, project.id],
  )
  const onSaved = useCallback(() => {
    void refreshMeasurements()
    void queryClient.invalidateQueries({ queryKey: ['project', project.id] })
  }, [refreshMeasurements, queryClient, project.id])
  const editor = useGeometryEditor(image.id, onSaved)
  const { state, dispatch } = editor
  const { regions, planes } = state.present

  const [tool, setTool] = useState<Tool>('select')
  const [drawLabel, setDrawLabel] = useState('wall')
  const [draft, setDraft] = useState<Point[]>([])
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [fitSignal, setFitSignal] = useState(0)
  const [pendingAxis, setPendingAxis] = useState<Reference['axis'] | null>(null)
  const [referenceStart, setReferenceStart] = useState<Point | null>(null)
  // A message about the work as it was when the save was tried; it goes away with the next edit.
  const [problemAt, setProblemAt] = useState<{ at: Snapshot; text: string } | null>(null)
  const [failedAt, setFailedAt] = useState<Snapshot | null>(null)
  const [tab, setTab] = useState<MeasureTab>('walls')
  const assist = useAssist(image.id)

  const dirty = isDirty(state)
  const plane = planes.find((p) => p.id === state.selectedPlaneId) ?? null
  const problem = problemAt?.at === state.present ? problemAt.text : null
  const saveState: SaveStateValue = editor.saving
    ? 'saving'
    : !dirty
      ? 'saved'
      : failedAt === state.present
        ? 'failed'
        : 'unsaved'
  useReportSaveState(saveState)

  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  // ---- tools
  const chooseTool = (next: Tool) => {
    if (next === tool) return
    if (tool === 'draw') setDraft([])
    if (tool === 'assist' || next === 'assist') assist.reset()
    if (tool === 'reference') {
      setPendingAxis(null)
      setReferenceStart(null)
    }
    setTool(next)
  }

  // ---- drawing
  const finishDraft = () => {
    const info = labelInfo(drawLabel)
    const points = [...draft]
    while (points.length > 1 && distance(points[points.length - 1], points[points.length - 2]) < CLOSE_PX) {
      points.pop() // a double-click adds the last point twice
    }
    if (points.length >= minPoints(info.kind)) {
      const top = regions.reduce((max, r) => Math.max(max, r.z_order), -1) + 1
      dispatch({ type: 'addRegion', region: newRegion(drawLabel, points, top) })
    }
    setDraft([])
    setTool('select')
  }

  const cancelDrawing = () => {
    assist.reset()
    setDraft([])
    setPendingAxis(null)
    setReferenceStart(null)
    setTool('select')
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') cancelDrawing()
    else if (e.key === 'Enter' && tool === 'draw' && !(e.target instanceof HTMLButtonElement)) finishDraft()
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      dispatch({ type: e.shiftKey ? 'redo' : 'undo' })
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && state.selectedRegionId && mode === 'regions') {
      if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)) {
        dispatch({ type: 'deleteRegion', id: state.selectedRegionId })
      }
    }
  }

  // ---- outline with help
  const acceptSuggestion = () => {
    const polygon = assist.suggestion?.polygon
    if (!polygon) return
    const top = regions.reduce((max, r) => Math.max(max, r.z_order), -1) + 1
    dispatch({ type: 'addRegion', region: newRegion(drawLabel, polygon, top, 'ai') })
    assist.reset()
    setTool('select')
  }

  // ---- walls and scale
  const addWall = () => {
    dispatch({ type: 'addPlane', plane: newPlane(defaultCorners(image.width, image.height), image.side, planes.length + 1) })
    setTool('select')
    setTab('walls')
  }

  const onReferencePoint = (point: Point) => {
    if (!plane || !pendingAxis) return
    if (!referenceStart) {
      setReferenceStart(point)
      return
    }
    const spec: CalibrationSpec = plane.calibration ?? { method: 'B-measured', references: [] }
    const reference: Reference = { p1: referenceStart, p2: point, axis: pendingAxis, length_m: 0 }
    dispatch({
      type: 'patchPlane',
      id: plane.id,
      patch: { calibration: { ...spec, references: [...spec.references, reference] } },
    })
    setReferenceStart(null)
    setPendingAxis(null)
    setTool('select')
  }

  // ---- sides
  const sides = useQuery({ queryKey: ['sides', project.id], queryFn: () => listSides(project.id), enabled: mode === 'measure' })
  const measurements = useQuery({
    queryKey: ['measurements', project.id],
    queryFn: () => getMeasurements(project.id),
    enabled: mode === 'measure',
  })
  const sideChange = useMutation({
    mutationFn: (p: { id: string; changes: Partial<SideInfo> }) =>
      patchSide(project.id, p.id, state.version, p.changes),
    onSuccess: (side) => {
      if (side.project_version) dispatch({ type: 'setVersion', version: side.project_version })
      void queryClient.invalidateQueries({ queryKey: ['sides', project.id] })
      void refreshMeasurements()
    },
    onError: (error) => {
      showErrorToast(errorCode(error))
      void editor.reload()
      void queryClient.invalidateQueries({ queryKey: ['sides', project.id] })
    },
  })

  const save = async () => {
    if (mode === 'measure') {
      // a half-finished scale would be refused by the server: say what is missing, where it is fixed
      const unfinished = planes.find((p) => calibrationProblem(p))
      if (unfinished) {
        setProblemAt({ at: state.present, text: calibrationProblem(unfinished) ?? '' })
        dispatch({ type: 'selectPlane', id: unfinished.id })
        setTab('scale')
        return
      }
    }
    const saved = await editor.save(state)
    setFailedAt(saved ? null : state.present)
  }

  // editing before the saved work has arrived would throw the edits away when it does
  if (editor.loading) return <EditorSkeleton label="Loading your outlines…" />

  const nextLabel = labelInfo(drawLabel)
  const assistAvailable = Boolean(assist.status?.available)
  const assistReady = assistAvailable && nextLabel.kind === 'polygon'

  const photo = (
    <div className="space-y-3">
      {photos.length > 1 && <PhotoSwitcher photos={photos} currentId={image.id} onPick={onPickPhoto} />}
      <EditorToolbar
        mode={mode}
        tool={tool}
        onTool={chooseTool}
        assistReady={assistReady}
        assistHint={assistAvailable ? 'Not for railings or roof edges' : 'Not available right now'}
        canUndo={canUndo(state)}
        canRedo={canRedo(state)}
        onUndo={() => dispatch({ type: 'undo' })}
        onRedo={() => dispatch({ type: 'redo' })}
        onFit={() => setFitSignal((n) => n + 1)}
        saveState={saveState}
        onSave={() => void save()}
      />
      <PhotoCanvas
        key={fitSignal}
        imageUrl={image.urls.working}
        imageWidth={image.width}
        imageHeight={image.height}
        mode={mode}
        regions={regions}
        planes={planes}
        hiddenLabels={hidden}
        tool={tool}
        drawLabel={drawLabel}
        draft={draft}
        referenceStart={referenceStart}
        selectedRegionId={state.selectedRegionId}
        selectedPlaneId={state.selectedPlaneId}
        onSelectRegion={(id) => dispatch({ type: 'selectRegion', id })}
        onSelectPlane={(id) => dispatch({ type: 'selectPlane', id })}
        onDraftAdd={(point) => setDraft((d) => [...d, point])}
        onDraftFinish={finishDraft}
        onRegionPoints={(id, points) => dispatch({ type: 'setPoints', id, points })}
        onInsertVertex={(id, index, point) => dispatch({ type: 'insertVertex', id, index, point })}
        onRemoveVertex={(id, index) => dispatch({ type: 'removeVertex', id, index })}
        onPlaneCorners={(id, corners) => dispatch({ type: 'setCorners', id, corners })}
        onReferencePoint={(point) => {
          if (pendingAxis) onReferencePoint(point)
        }}
        assist={
          mode === 'regions' && tool === 'assist'
            ? {
                clicks: assist.clicks,
                corner: assist.corner,
                box: assist.box,
                preview: assist.suggestion?.polygon ?? null,
                onPoint: assist.onPoint,
              }
            : undefined
        }
      />
      <p className="text-small text-ink-soft">
        {mode === 'regions'
          ? 'Scroll or pinch to zoom. Drag the white handles to change a shape; double-click (or press and hold) a handle to remove it; click a small circle on a side to add a handle.'
          : 'Scroll or pinch to zoom. Drag the numbered corners of the wall onto the corners of the wall in the photo.'}
      </p>
    </div>
  )

  const regionsPanel = (
    <>
      <PartCard label={drawLabel} onLabel={setDrawLabel} tool={tool} assistAvailable={assistAvailable} />
      {tool === 'draw' && (
        <DrawCard label={drawLabel} points={draft.length} onFinish={finishDraft} onCancel={cancelDrawing} />
      )}
      {tool === 'assist' && (
        <AssistCard
          label={drawLabel}
          mode={assist.mode}
          onMode={assist.setMode}
          leaveOut={assist.leaveOut}
          onLeaveOut={assist.setLeaveOut}
          canLeaveOut={assist.clicks.length > 0 || assist.box !== null}
          busy={assist.busy}
          hasSuggestion={assist.suggestion !== null}
          cornerPlaced={assist.corner !== null}
          usable={nextLabel.kind === 'polygon'}
          onUse={acceptSuggestion}
          onReset={assist.reset}
          onCancel={cancelDrawing}
        />
      )}
      <RegionPanel
        regions={regions}
        planes={planes}
        selectedId={state.selectedRegionId}
        hiddenLabels={hidden}
        units={project.display_units}
        onSelect={(id) => dispatch({ type: 'selectRegion', id })}
        onPatch={(id, patch) => dispatch({ type: 'patchRegion', id, patch })}
        onDelete={(id) => dispatch({ type: 'deleteRegion', id })}
        onMoveZ={(id, delta) => dispatch({ type: 'moveZ', id, delta })}
        onToggleLabel={(label) =>
          setHidden((h) => {
            const next = new Set(h)
            if (next.has(label)) next.delete(label)
            else next.add(label)
            return next
          })
        }
      />
      <OutlineTips />
    </>
  )

  const measurePanel = (
    <Tabs<MeasureTab>
      label="Measuring"
      value={tab}
      onChange={setTab}
      items={[
        {
          value: 'walls',
          label: 'Walls',
          content: (
            <WallsTab
              planes={planes}
              selectedId={state.selectedPlaneId}
              onSelect={(id) => dispatch({ type: 'selectPlane', id })}
              onAdd={addWall}
              onPatch={(id, patch) => dispatch({ type: 'patchPlane', id, patch })}
              onDelete={(id) => dispatch({ type: 'deletePlane', id })}
              onGoToScale={() => setTab('scale')}
            />
          ),
        },
        {
          value: 'scale',
          label: 'Scale',
          content: plane ? (
            <CalibrationPanel
              plane={plane}
              regions={regions}
              units={project.display_units}
              pendingAxis={pendingAxis}
              problem={problem}
              saved={plane.status === 'calibrated' && !dirty && Boolean(plane.scale_x)}
              onChange={(calibration) => dispatch({ type: 'patchPlane', id: plane.id, patch: { calibration } })}
              onStartReference={(axis) => {
                setPendingAxis(axis)
                setReferenceStart(null)
                setTool('reference')
              }}
              onCancelReference={cancelDrawing}
            />
          ) : (
            <EmptyState
              as="h3"
              title="Add a wall first"
              action={<Button onClick={() => setTab('walls')}>Go to Walls</Button>}
            >
              The scale belongs to a wall. Add a wall and move its corners onto the wall in the photo.
            </EmptyState>
          ),
        },
        {
          value: 'sides',
          label: 'Sides',
          content: sides.data ? (
            <SidesPanel
              sides={sides.data}
              units={project.display_units}
              busy={sideChange.isPending}
              onChange={(id, changes) => sideChange.mutate({ id, changes })}
            />
          ) : (
            <div aria-busy="true" className="space-y-3">
              <Skeleton className="h-32 w-full" />
              <Skeleton className="h-32 w-full" />
            </div>
          ),
        },
        {
          value: 'results',
          label: 'Results',
          content: <MeasurementsPanel data={measurements.data} units={project.display_units} stale={dirty} />,
        },
      ]}
    />
  )

  return (
    <div onKeyDown={onKeyDown}>
      <SplitWorkspace
        photo={photo}
        photoLabel="Photo"
        panel={mode === 'regions' ? regionsPanel : measurePanel}
        panelLabel={mode === 'regions' ? 'Outline tools' : 'Measuring tools'}
      />
    </div>
  )
}
