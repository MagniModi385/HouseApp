import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ImageOff } from 'lucide-react'
import { useCallback, useContext, useEffect, useState } from 'react'

import { listImages, type ImageItem } from '../api/images'
import type { Project } from '../api/projects'
import { useAssist } from '../hooks/useAssist'
import { useFindParts } from '../hooks/useFindParts'
import { useGeometryEditor } from '../hooks/useGeometryEditor'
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
import { newFramesForWalls } from '../lib/frames'
import { regionsToAdd, shapeOf } from '../lib/foundParts'
import { distance, labelInfo, minPoints, type Point } from '../lib/geometry'
import { Button, EmptyState, Notice, Skeleton, type SaveStateValue } from '../ui'
import { SplitWorkspace, useReportSaveState, WorkspaceContext } from '../workspace'
import { MeasurePanel } from './measure/MeasurePanel'
import { AssistCard } from './outline/AssistCard'
import { Checklist } from './outline/Checklist'
import { DrawCard } from './outline/DrawCard'
import { EditorToolbar } from './outline/EditorToolbar'
import { FindPartsCard } from './outline/FindPartsCard'
import { OutlineTips } from './outline/OutlineTips'
import { PartButtons } from './outline/PartButtons'
import { PhotoSwitcher } from './outline/PhotoSwitcher'
import { PhotoCanvas, type Tool } from './PhotoCanvas'
import { RegionPanel } from './RegionPanel'

const CLOSE_PX = 6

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
  // The Measure step starts with a wall frame for every wall outline that has none, so nobody draws the same wall twice.
  const editor = useGeometryEditor(image.id, onSaved, mode === 'measure' ? image.side : false)
  const { state, dispatch } = editor
  const { regions, planes } = state.present

  const [tool, setTool] = useState<Tool>('select')
  const [drawLabel, setDrawLabel] = useState('wall')
  const [draft, setDraft] = useState<Point[]>([])
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [fitSignal, setFitSignal] = useState(0)
  // marking a known length on the photo: which line is wanted ("any": either way, it is worked out from the clicks)
  const [marking, setMarking] = useState<Reference['axis'] | 'any' | null>(null)
  const [referenceStart, setReferenceStart] = useState<Point | null>(null)
  // A message about the work as it was when the save was tried; it goes away with the next edit.
  const [problemAt, setProblemAt] = useState<{ at: Snapshot; text: string } | null>(null)
  const [failedAt, setFailedAt] = useState<Snapshot | null>(null)
  const assist = useAssist(image.id)
  const find = useFindParts(image.id)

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
      setMarking(null)
      setReferenceStart(null)
    }
    setTool(next)
  }

  /** Choosing a part starts outlining it at once (with help, when that is what is switched on). */
  const choosePart = (label: string) => {
    if (find.phase === 'result' || find.phase === 'failed') find.dismiss()
    if (label !== drawLabel && tool === 'draw') setDraft([])
    setDrawLabel(label)
    if (tool === 'assist' && labelInfo(label).kind === 'polygon') {
      assist.reset()
      return
    }
    chooseTool('draw')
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
    setMarking(null)
    setReferenceStart(null)
    setTool('select')
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      cancelDrawing()
      if (find.phase === 'result') find.dismiss()
    } else if (e.key === 'Enter' && tool === 'draw' && !(e.target instanceof HTMLButtonElement)) finishDraft()
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      dispatch({ type: e.shiftKey ? 'redo' : 'undo' })
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && state.selectedRegionId && mode === 'regions') {
      if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)) {
        dispatch({ type: 'deleteRegion', id: state.selectedRegionId })
      }
    }
  }

  // ---- find the parts for me
  const startFinding = () => {
    cancelDrawing()
    find.start()
  }

  /** The ticked parts become outlines, all in one undo step; a part already outlined is left out. */
  const addFoundParts = () => {
    const { regions: added, skipped } = regionsToAdd(find.parts, find.ticked, regions, image.width, image.height)
    if (added.length > 0) dispatch({ type: 'addRegions', regions: added })
    find.finish({ added: added.length, skipped })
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

  // ---- walls and their size
  const addWall = () => {
    // a wall outline with no frame gets one from its own shape; otherwise a frame in the middle of the photo
    const [fromOutline] = newFramesForWalls(regions, planes, image.side)
    dispatch({
      type: 'addPlane',
      plane: fromOutline ?? newPlane(defaultCorners(image.width, image.height), image.side, planes.length + 1),
    })
    setTool('select')
  }

  const startMarking = (axis: Reference['axis'] | 'any') => {
    setMarking(axis)
    setReferenceStart(null)
    setTool('reference')
  }

  const onReferencePoint = (point: Point) => {
    if (!plane || !marking) return
    if (!referenceStart) {
      setReferenceStart(point)
      return
    }
    if (distance(referenceStart, point) < CLOSE_PX) return
    const axis =
      marking === 'any'
        ? Math.abs(point[0] - referenceStart[0]) >= Math.abs(point[1] - referenceStart[1])
          ? 'horizontal'
          : 'vertical'
        : marking
    const spec: CalibrationSpec = plane.calibration ?? { method: plane.oblique ? 'B-measured' : 'C', references: [] }
    const reference: Reference = { p1: referenceStart, p2: point, axis, length_m: 0 }
    dispatch({
      type: 'patchPlane',
      id: plane.id,
      patch: { calibration: { ...spec, references: [...spec.references, reference] } },
    })
    setReferenceStart(null)
    setMarking(null)
    setTool('select')
  }

  const save = async () => {
    if (mode === 'measure') {
      // a half-finished size would be refused by the server: say what is missing, where it is fixed
      const unfinished = planes.find((p) => calibrationProblem(p))
      if (unfinished) {
        setProblemAt({ at: state.present, text: calibrationProblem(unfinished) ?? '' })
        dispatch({ type: 'selectPlane', id: unfinished.id })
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
  const finding = find.phase === 'running'
  const assistReady = assistAvailable && nextLabel.kind === 'polygon' && !finding
  const armed = tool === 'draw' || tool === 'assist'

  const countOf = (label: string) => regions.filter((r) => r.label === label).length
  const counts = {
    walls: countOf('wall'),
    windows: countOf('window'),
    doors: countOf('door'),
    balconies: countOf('balcony'),
    pillars: countOf('pillar'),
    gates: countOf('gate'),
    railings: countOf('railing'),
    roofs: countOf('roof'),
    roofEdges: countOf('roof_edge'),
    parapets: countOf('parapet'),
  }
  const ready = !dirty && state.saved.regions.some((r) => r.label === 'wall')

  const photo = (
    <div className="space-y-3">
      {photos.length > 1 && <PhotoSwitcher photos={photos} currentId={image.id} onPick={onPickPhoto} />}
      <EditorToolbar
        mode={mode}
        tool={tool}
        onTool={(next) => {
          if (next === 'assist' && (find.phase === 'result' || find.phase === 'failed')) find.dismiss()
          chooseTool(next)
        }}
        assistReady={assistReady}
        assistHint={
          finding
            ? 'Wait while we look at your photo'
            : assistAvailable
              ? 'Not for railings or roof edges'
              : 'Not available right now'
        }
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
        suggestions={
          mode === 'regions' && find.phase === 'result'
            ? {
                items: find.parts.flatMap((part, i) => {
                  const points = shapeOf(part, image.width, image.height)
                  return points ? [{ index: i, label: part.label, points, ticked: Boolean(find.ticked[i]) }] : []
                }),
                highlight: find.highlight,
              }
            : undefined
        }
        onReferencePoint={(point) => {
          if (marking) onReferencePoint(point)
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
          ? find.phase === 'result' && find.parts.length > 0
            ? 'The dashed outlines are suggestions. Nothing is added until you press Add the ticked parts.'
            : 'Choose a part, then click around it on the photo. Drag the white dots to fine-tune a shape.'
          : plane
            ? 'Wall corners: drag the four dots to the four corners of the wall, where it meets the ground and the roof line.'
            : 'Outline a wall in step 3 and its corners appear here.'}
      </p>
    </div>
  )

  const regionsPanel = (
    <>
      <Checklist counts={counts} ready={ready} />
      {find.available && (
        <FindPartsCard
          phase={find.phase}
          disabledReason={image.status === 'checking' ? 'We are still checking this photo. Try again in a moment.' : null}
          parts={find.parts}
          ticked={find.ticked}
          outcome={find.outcome}
          failure={find.failure}
          onFind={startFinding}
          onToggle={find.toggle}
          onHighlight={find.setHighlight}
          onAdd={addFoundParts}
          onDismiss={find.dismiss}
        />
      )}
      <PartButtons
        label={drawLabel}
        armed={armed}
        onChoose={choosePart}
        assistAvailable={assistAvailable}
        disabled={finding}
      />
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
    <>
      {editor.framesGuessed && planes.length > 0 && (
        <Notice
          tone="warn"
          title="Check the four corners"
          action={
            <Button size="sm" onClick={editor.confirmFrames}>
              The corners look right
            </Button>
          }
        >
          We placed the corners from the shape of your wall, which also holds the roof or the steps. Make sure each dot sits on
          a real corner of the wall, then type its size.
        </Notice>
      )}
    <MeasurePanel
      project={project}
      planes={planes}
      regions={regions}
      selectedPlaneId={state.selectedPlaneId}
      version={state.version}
      dirty={dirty}
      problem={problem}
      marking={marking !== null}
      onSelectPlane={(id) => dispatch({ type: 'selectPlane', id })}
      onPatchPlane={(id, patch) => dispatch({ type: 'patchPlane', id, patch })}
      onAddWall={addWall}
      onDeleteWall={(id) => dispatch({ type: 'deletePlane', id })}
      onStartMarking={startMarking}
      onCancelMarking={cancelDrawing}
      onVersion={(version) => {
        dispatch({ type: 'setVersion', version })
        // the project's own version moved too: the steps after this one save with it
        void queryClient.invalidateQueries({ queryKey: ['project', project.id] })
      }}
      onReload={() => void editor.reload()}
    />
    </>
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
