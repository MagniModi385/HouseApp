import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'

import { getMeasurements, listSides, patchSide, type SideInfo } from '../api/geometry'
import { listImages, SIDE_NAMES, type ImageItem } from '../api/images'
import type { Project } from '../api/projects'
import { useAssist } from '../hooks/useAssist'
import { useGeometryEditor } from '../hooks/useGeometryEditor'
import { errorCode } from '../lib/apiError'
import {
  canRedo,
  canUndo,
  defaultCorners,
  isDirty,
  newPlane,
  newRegion,
  type CalibrationSpec,
  type Reference,
} from '../lib/editorState'
import { calibrationProblem } from '../lib/calibration'
import { LABELS, distance, labelInfo, minPoints, type Point } from '../lib/geometry'
import { showErrorToast } from '../lib/toastError'
import { CalibrationPanel } from './CalibrationPanel'
import { inputClass, primaryButtonClass, secondaryButtonClass } from './FormField'
import { MeasurementsPanel } from './MeasurementsPanel'
import { PhotoCanvas, type Tool } from './PhotoCanvas'
import { RegionPanel } from './RegionPanel'
import { SidesPanel } from './SidesPanel'

const SIDE_LABELS: Record<string, string> = { front: 'Front', left: 'Left side', right: 'Right side', rear: 'Back' }
const CLOSE_PX = 6

export function GeometryEditor({ project, mode }: { project: Project; mode: 'regions' | 'measure' }) {
  const images = useQuery({ queryKey: ['images', project.id], queryFn: () => listImages(project.id) })
  const usable = (images.data ?? []).filter((i) => i.status !== 'rejected')
  const [pickedId, setPickedId] = useState<string | null>(null)
  const image = usable.find((i) => i.id === pickedId) ?? usable[0] ?? null

  if (images.isPending) return <p className="text-slate-600">Loading…</p>
  if (!image) {
    return (
      <p className="rounded border border-slate-200 bg-white p-4 text-slate-700">
        Add a photo first (step 2). Photos the automatic check refused cannot be used.
      </p>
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
  const usable = photos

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
  const [problem, setProblem] = useState<string | null>(null)
  const assist = useAssist(image.id)

  const dirty = isDirty(state)
  const plane = planes.find((p) => p.id === state.selectedPlaneId) ?? null

  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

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
    else if (e.key === 'Enter' && tool === 'draw') finishDraft()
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
    if (!image) return
    dispatch({ type: 'addPlane', plane: newPlane(defaultCorners(image.width, image.height), image.side, planes.length + 1) })
    setTool('select')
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
    const bad = planes.map(calibrationProblem).find(Boolean) ?? null
    setProblem(bad)
    if (bad) return
    await editor.save(state)
  }

  // editing before the saved work has arrived would throw the edits away when it does
  if (editor.loading) return <p className="text-slate-600">Loading your outlines…</p>

  const nextLabel = labelInfo(drawLabel)

  return (
    <div className="space-y-4" onKeyDown={onKeyDown}>
      <div className="flex flex-wrap items-end gap-3">
        {usable.length > 1 && (
          <div>
            <label htmlFor="photo-pick" className="block text-sm font-medium text-slate-800">
              Photo
            </label>
            <select
              id="photo-pick"
              className={`${inputClass} py-1`}
              value={image.id}
              onChange={(e) => onPickPhoto(e.target.value)}
            >
              {usable.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.filename}
                  {i.side ? ` (${SIDE_LABELS[i.side]})` : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        <div role="toolbar" aria-label="Tools" className="flex flex-wrap items-center gap-2">
          <button type="button" aria-pressed={tool === 'select'} className={tool === 'select' ? primaryButtonClass : secondaryButtonClass} onClick={() => setTool('select')}>
            Select and edit
          </button>
          <button type="button" aria-pressed={tool === 'pan'} className={tool === 'pan' ? primaryButtonClass : secondaryButtonClass} onClick={() => setTool('pan')}>
            Move the photo
          </button>
          <button type="button" className={secondaryButtonClass} onClick={() => setFitSignal((n) => n + 1)}>
            Fit to screen
          </button>
          <button type="button" className={secondaryButtonClass} disabled={!canUndo(state)} onClick={() => dispatch({ type: 'undo' })}>
            Undo
          </button>
          <button type="button" className={secondaryButtonClass} disabled={!canRedo(state)} onClick={() => dispatch({ type: 'redo' })}>
            Redo
          </button>
        </div>

        <div className="ml-auto flex items-center gap-3">
          <span role="status" className="text-sm text-slate-700">
            {editor.saving ? 'Saving…' : dirty ? 'Unsaved changes' : 'Saved'}
          </span>
          <button type="button" className={primaryButtonClass} disabled={!dirty || editor.saving} onClick={() => void save()}>
            Save
          </button>
        </div>
      </div>

      {mode === 'regions' && (
        <div className="flex flex-wrap items-end gap-3 rounded border border-slate-200 bg-white p-3">
          <div>
            <label htmlFor="draw-label" className="block text-sm font-medium text-slate-800">
              Part to outline
            </label>
            <select id="draw-label" className={`${inputClass} py-1`} value={drawLabel} onChange={(e) => setDrawLabel(e.target.value)}>
              {LABELS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
          {tool === 'draw' ? (
            <>
              <button type="button" className={primaryButtonClass} disabled={draft.length < minPoints(nextLabel.kind)} onClick={finishDraft}>
                Finish outline
              </button>
              <button type="button" className={secondaryButtonClass} onClick={cancelDrawing}>
                Cancel
              </button>
              <p role="status" className="text-sm text-slate-700">
                Click around the {nextLabel.name.toLowerCase()}. Double-click or press Enter to finish.
              </p>
            </>
          ) : tool === 'assist' ? null : (
            <>
              <button type="button" className={primaryButtonClass} onClick={() => setTool('draw')}>
                Draw
              </button>
              <button
                type="button"
                className={secondaryButtonClass}
                disabled={!assist.status?.available || nextLabel.kind !== 'polygon'}
                onClick={() => {
                  assist.reset()
                  setTool('assist')
                }}
              >
                Outline with help
              </button>
            </>
          )}
          <p className="text-xs text-slate-600">{nextLabel.help}</p>
          {tool !== 'draw' && tool !== 'assist' && !assist.status?.available && (
            <p className="w-full text-xs text-slate-600">
              Outline with help is not available right now. Draw the parts by hand.
            </p>
          )}
          {tool !== 'draw' && tool !== 'assist' && assist.status?.available && nextLabel.kind !== 'polygon' && (
            <p className="w-full text-xs text-slate-600">Railings and roof edges are drawn by hand.</p>
          )}
        </div>
      )}

      {mode === 'regions' && tool === 'assist' && (
        <section aria-label="Outline with help" className="space-y-3 rounded border border-blue-700 bg-white p-3">
          <div className="flex flex-wrap items-center gap-4">
            <fieldset className="flex flex-wrap items-center gap-3">
              <legend className="sr-only">How to point at the part</legend>
              <label className="flex items-center gap-1 text-sm text-slate-800">
                <input
                  type="radio"
                  name="assist-mode"
                  checked={assist.mode === 'click'}
                  onChange={() => assist.setMode('click')}
                />
                Click on the part
              </label>
              <label className="flex items-center gap-1 text-sm text-slate-800">
                <input
                  type="radio"
                  name="assist-mode"
                  checked={assist.mode === 'box'}
                  onChange={() => assist.setMode('box')}
                />
                Draw a box around it
              </label>
            </fieldset>
            <label className="flex items-center gap-1 text-sm text-slate-800">
              <input
                type="checkbox"
                checked={assist.leaveOut}
                disabled={assist.clicks.length === 0 && !assist.box}
                onChange={(e) => assist.setLeaveOut(e.target.checked)}
              />
              The next click marks what to leave out
            </label>
          </div>
          <p role="status" className="text-sm text-slate-700">
            {assist.busy
              ? 'Working out the outline…'
              : assist.suggestion
                ? 'Here is a suggested outline. Use it, or click again to improve it.'
                : assist.mode === 'box'
                  ? assist.corner
                    ? 'Now click the opposite corner of the box.'
                    : `Click one corner of a box around the ${nextLabel.name.toLowerCase()}.`
                  : `Click on the ${nextLabel.name.toLowerCase()}.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primaryButtonClass} disabled={!assist.suggestion || assist.busy} onClick={acceptSuggestion}>
              Use this outline
            </button>
            <button type="button" className={secondaryButtonClass} onClick={assist.reset}>
              Start again
            </button>
            <button type="button" className={secondaryButtonClass} onClick={cancelDrawing}>
              Cancel
            </button>
          </div>
          <p className="text-xs text-slate-600">
            The outline is a suggestion. You can move its corners afterwards, like any other outline.
          </p>
        </section>
      )}

      {mode === 'measure' && (
        <div className="flex flex-wrap items-center gap-2 rounded border border-slate-200 bg-white p-3">
          <span className="text-sm font-medium text-slate-900">Walls in this photo:</span>
          {planes.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={p.id === state.selectedPlaneId}
              className={p.id === state.selectedPlaneId ? primaryButtonClass : secondaryButtonClass}
              onClick={() => dispatch({ type: 'selectPlane', id: p.id })}
            >
              {p.name}
            </button>
          ))}
          <button type="button" className={secondaryButtonClass} onClick={addWall}>
            Add a wall
          </button>
          {planes.length === 0 && (
            <p className="text-sm text-slate-600">
              Add a wall, then drag its four corners onto the corners of the wall in the photo.
            </p>
          )}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-2">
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
          <p className="text-xs text-slate-600">
            Scroll or pinch to zoom. Drag the white handles to change a shape; double-click (or press and hold) a
            handle to remove it; click a small circle on a side to add a handle.
          </p>
        </div>

        <div className="space-y-5">
          {mode === 'regions' && (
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
          )}

          {mode === 'measure' && plane && (
            <section aria-label="Selected wall" className="space-y-4 rounded border border-slate-200 bg-white p-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="plane-name" className="block text-sm font-medium text-slate-800">
                    Name
                  </label>
                  <input
                    id="plane-name"
                    className={inputClass}
                    value={plane.name}
                    maxLength={60}
                    onChange={(e) => dispatch({ type: 'patchPlane', id: plane.id, patch: { name: e.target.value } })}
                  />
                </div>
                <div>
                  <label htmlFor="plane-side" className="block text-sm font-medium text-slate-800">
                    Which side?
                  </label>
                  <select
                    id="plane-side"
                    className={inputClass}
                    value={plane.side ?? ''}
                    onChange={(e) =>
                      dispatch({ type: 'patchPlane', id: plane.id, patch: { side: e.target.value || null } })
                    }
                  >
                    <option value="">Same as the photo</option>
                    {SIDE_NAMES.map((s) => (
                      <option key={s} value={s}>
                        {SIDE_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <CalibrationPanel
                plane={plane}
                regions={regions}
                units={project.display_units}
                pendingAxis={pendingAxis}
                onChange={(calibration) => dispatch({ type: 'patchPlane', id: plane.id, patch: { calibration } })}
                onStartReference={(axis) => {
                  setPendingAxis(axis)
                  setReferenceStart(null)
                  setTool('reference')
                }}
                onCancelReference={cancelDrawing}
              />
              {problem && (
                <p role="alert" className="text-sm text-red-800">
                  {problem}
                </p>
              )}
              {plane.status === 'calibrated' && !dirty && plane.scale_x && (
                <p className="text-sm text-green-900">
                  Scale saved. Outlines on this wall are now measured.
                </p>
              )}
              <button
                type="button"
                className="rounded border border-red-300 bg-white px-3 py-1.5 text-sm text-red-800 hover:bg-red-50"
                onClick={() => dispatch({ type: 'deletePlane', id: plane.id })}
              >
                Delete this wall
              </button>
            </section>
          )}

          {mode === 'measure' && sides.data && (
            <SidesPanel
              sides={sides.data}
              units={project.display_units}
              busy={sideChange.isPending}
              onChange={(id, changes) => sideChange.mutate({ id, changes })}
            />
          )}
          {mode === 'measure' && (
            <>
              {dirty && (
                <p className="text-xs text-amber-900">These figures are from your last save. Save to update them.</p>
              )}
              <MeasurementsPanel data={measurements.data} units={project.display_units} />
            </>
          )}
        </div>
      </div>
    </div>
  )
}
