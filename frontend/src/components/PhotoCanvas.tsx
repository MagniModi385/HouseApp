import type Konva from 'konva'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Circle, Group, Image as KImage, Layer, Line, Stage } from 'react-konva'

import type { EditorPlane, EditorRegion } from '../lib/editorState'
import { midpoints } from '../lib/editorState'
import { distance, flatten, labelInfo, type Point } from '../lib/geometry'

export type Tool = 'select' | 'pan' | 'draw' | 'reference' | 'assist'

interface Props {
  imageUrl: string
  imageWidth: number
  imageHeight: number
  /** regions: outlines are editable. measure: walls (planes) are editable. */
  mode: 'regions' | 'measure'
  regions: EditorRegion[]
  planes: EditorPlane[]
  hiddenLabels: Set<string>
  tool: Tool
  drawLabel: string
  draft: Point[]
  referenceStart: Point | null
  selectedRegionId: string | null
  selectedPlaneId: string | null
  onSelectRegion: (id: string | null) => void
  onSelectPlane: (id: string | null) => void
  onDraftAdd: (point: Point) => void
  onDraftFinish: () => void
  onRegionPoints: (id: string, points: Point[]) => void
  onInsertVertex: (id: string, index: number, point: Point) => void
  onRemoveVertex: (id: string, index: number) => void
  onPlaneCorners: (id: string, corners: Point[]) => void
  onReferencePoint: (point: Point) => void
  /** "Outline with help" (all optional: the measure step does not use it) */
  assist?: {
    clicks: { x: number; y: number; label: 0 | 1 }[]
    corner: Point | null
    box: [number, number, number, number] | null
    preview: Point[] | null
    onPoint: (point: Point) => void
  }
  /**
   * "Find the parts for me": what the app found, drawn as dashed outlines until they are added. Clicks on the photo
   * add nothing while they are showing.
   */
  suggestions?: {
    items: { index: number; label: string; points: Point[]; ticked: boolean }[]
    /** The `index` of the one to pick out (the row the pointer is on), or null. */
    highlight: number | null
  }
}

const LONG_PRESS_MS = 600
const EDGE_ROOM = 16 // px of margin around the photo
const MIN_HEIGHT = 280
const MAX_HEIGHT = 640

function useLoadedImage(url: string): HTMLImageElement | null {
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  useEffect(() => {
    const element = new window.Image()
    element.onload = () => setImage(element)
    element.src = url
    return () => {
      element.onload = null
    }
  }, [url])
  return image
}

const isTouchDevice = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(pointer: coarse)').matches

export function PhotoCanvas(props: Props) {
  const {
    imageUrl,
    imageWidth,
    imageHeight,
    mode,
    regions,
    planes,
    hiddenLabels,
    tool,
    draft,
    referenceStart,
    selectedRegionId,
    selectedPlaneId,
  } = props
  const image = useLoadedImage(imageUrl)
  const wrapper = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(640)
  // null means: fit the photo into the frame
  const [userView, setUserView] = useState<{ scale: number; x: number; y: number } | null>(null)
  const [live, setLive] = useState<{ planeId: string; corners: Point[] } | null>(null)
  const pinch = useRef<{ distance: number; center: Point } | null>(null)
  const press = useRef<number | null>(null)

  // a little room around the photo, so a corner dot on the very edge of the picture can still be grabbed
  const height = Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, ((width - 2 * EDGE_ROOM) * imageHeight) / imageWidth + 2 * EDGE_ROOM))
  const fitScale = Math.min((width - 2 * EDGE_ROOM) / imageWidth, (height - 2 * EDGE_ROOM) / imageHeight)
  const fitView = {
    scale: fitScale,
    x: (width - imageWidth * fitScale) / 2,
    y: (height - imageHeight * fitScale) / 2,
  }
  const view = userView ?? fitView
  const handle = (isTouchDevice() ? 14 : 8) / view.scale

  useEffect(() => {
    const node = wrapper.current
    if (!node) return
    const update = () => setWidth(Math.max(240, node.clientWidth))
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const ordered = useMemo(
    () =>
      [...regions]
        .filter((r) => !hiddenLabels.has(r.label))
        .sort((a, b) => a.z_order - b.z_order),
    [regions, hiddenLabels],
  )

  const suggestionsOpen = (props.suggestions?.items.length ?? 0) > 0

  const zoomAt = (pointer: { x: number; y: number }, factor: number) => {
    setUserView((current) => {
      const v = current ?? fitView
      const scale = Math.min(Math.max(v.scale * factor, fitScale * 0.5), fitScale * 24)
      const at = { x: (pointer.x - v.x) / v.scale, y: (pointer.y - v.y) / v.scale }
      return { scale, x: pointer.x - at.x * scale, y: pointer.y - at.y * scale }
    })
  }

  const onWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault()
    const pointer = e.target.getStage()?.getPointerPosition()
    if (pointer) zoomAt(pointer, e.evt.deltaY > 0 ? 1 / 1.12 : 1.12)
  }

  const onTouchMove = (e: Konva.KonvaEventObject<TouchEvent>) => {
    const touches = e.evt.touches
    if (touches.length !== 2) return
    e.evt.preventDefault()
    const stage = e.target.getStage()
    const box = stage?.container().getBoundingClientRect()
    if (!box) return
    const a = { x: touches[0].clientX - box.left, y: touches[0].clientY - box.top }
    const b = { x: touches[1].clientX - box.left, y: touches[1].clientY - box.top }
    const center: Point = [(a.x + b.x) / 2, (a.y + b.y) / 2]
    const dist = Math.hypot(a.x - b.x, a.y - b.y)
    const last = pinch.current
    if (last) {
      zoomAt({ x: center[0], y: center[1] }, dist / last.distance)
      setUserView((current) => {
        const v = current ?? fitView
        return { ...v, x: v.x + center[0] - last.center[0], y: v.y + center[1] - last.center[1] }
      })
    }
    pinch.current = { distance: dist, center }
  }

  const imagePoint = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>): Point | null => {
    const pos = e.target.getStage()?.getRelativePointerPosition()
    if (!pos) return null
    return [
      Math.min(Math.max(pos.x, 0), imageWidth),
      Math.min(Math.max(pos.y, 0), imageHeight),
    ]
  }

  const onStageClick = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    const point = imagePoint(e)
    if (!point) return
    if (suggestionsOpen) {
      if (tool === 'select' && (e.target === e.target.getStage() || e.target.name() === 'photo')) props.onSelectRegion(null)
      return
    }
    if (tool === 'draw') props.onDraftAdd(point)
    else if (tool === 'reference') props.onReferencePoint(point)
    else if (tool === 'assist') props.assist?.onPoint(point)
    else if (tool === 'select' && (e.target === e.target.getStage() || e.target.name() === 'photo')) {
      props.onSelectRegion(null)
    }
  }

  // Konva calls any two clicks within 400 ms a double-click, wherever they are. Only a
  // double-click on the spot of the last point finishes the outline, so quick clicking
  // around a shape doesn't end it early.
  const onStageDouble = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if (tool !== 'draw' || suggestionsOpen) return
    const point = imagePoint(e)
    const last = draft[draft.length - 1]
    if (point && last && distance(point, last) * view.scale < 12) props.onDraftFinish()
  }

  const clearPress = () => {
    if (press.current !== null) window.clearTimeout(press.current)
    press.current = null
  }
  const startPress = (action: () => void) => {
    clearPress()
    press.current = window.setTimeout(action, LONG_PRESS_MS)
  }

  const interactive = mode === 'regions' && tool === 'select'

  return (
    <div
      ref={wrapper}
      className="w-full overflow-hidden rounded-card border border-line-strong bg-line"
      style={{ touchAction: 'none' }}
    >
      <Stage
        width={width}
        height={height}
        scaleX={view.scale}
        scaleY={view.scale}
        x={view.x}
        y={view.y}
        draggable={tool === 'pan'}
        onDragEnd={(e) => {
          if (e.target === e.target.getStage()) {
            setUserView((current) => ({ ...(current ?? fitView), x: e.target.x(), y: e.target.y() }))
          }
        }}
        onWheel={onWheel}
        onTouchMove={onTouchMove}
        onTouchEnd={() => {
          pinch.current = null
        }}
        onClick={onStageClick}
        onTap={onStageClick}
        onDblClick={onStageDouble}
        onDblTap={onStageDouble}
        style={{ cursor: tool === 'draw' || tool === 'reference' || tool === 'assist' ? 'crosshair' : tool === 'pan' ? 'grab' : 'default' }}
      >
        <Layer>
          {image && <KImage image={image} width={imageWidth} height={imageHeight} name="photo" />}

          {/* outlines */}
          {ordered
            // measuring is about the wall frame: the wall's own outline would be a second shape for the same wall
            .filter((region) => !(mode === 'measure' && region.label === 'wall'))
            .map((region) => {
            const info = labelInfo(region.label)
            const selected = region.id === selectedRegionId
            const closed = region.geometry_type === 'polygon'
            return (
              <Line
                key={region.id}
                points={flatten(region.points)}
                closed={closed}
                fill={closed ? `${info.color}${selected ? '55' : '33'}` : undefined}
                stroke={info.color}
                strokeWidth={selected ? 3 : 2}
                strokeScaleEnabled={false}
                listening={interactive}
                draggable={interactive && selected}
                hitStrokeWidth={14}
                onClick={(e) => {
                  e.cancelBubble = true
                  props.onSelectRegion(region.id)
                }}
                onTap={(e) => {
                  e.cancelBubble = true
                  props.onSelectRegion(region.id)
                }}
                onDragEnd={(e) => {
                  const dx = e.target.x()
                  const dy = e.target.y()
                  e.target.position({ x: 0, y: 0 })
                  props.onRegionPoints(
                    region.id,
                    region.points.map(([x, y]) => [x + dx, y + dy] as Point),
                  )
                }}
              />
            )
          })}

          {/* handles of the selected outline */}
          {interactive &&
            ordered
              .filter((r) => r.id === selectedRegionId)
              .map((region) => (
                <Group key={`handles-${region.id}`}>
                  {midpoints(region.points, region.geometry_type === 'polygon').map((m) => (
                    <Circle
                      key={`mid-${m.index}`}
                      x={m.at[0]}
                      y={m.at[1]}
                      radius={handle * 0.6}
                      stroke="#1b1a17"
                      strokeWidth={1.5}
                      strokeScaleEnabled={false}
                      fill="#ffffff"
                      onClick={() => props.onInsertVertex(region.id, m.index, m.at)}
                      onTap={() => props.onInsertVertex(region.id, m.index, m.at)}
                    />
                  ))}
                  {region.points.map((p, i) => (
                    <Circle
                      key={`v-${i}`}
                      x={p[0]}
                      y={p[1]}
                      radius={handle}
                      fill="#ffffff"
                      stroke={labelInfo(region.label).color}
                      strokeWidth={2}
                      strokeScaleEnabled={false}
                      draggable
                      onDragStart={clearPress}
                      onDragEnd={(e) => {
                        const next = region.points.map((q) => [...q] as Point)
                        next[i] = [
                          Math.min(Math.max(e.target.x(), 0), imageWidth),
                          Math.min(Math.max(e.target.y(), 0), imageHeight),
                        ]
                        props.onRegionPoints(region.id, next)
                      }}
                      onDblClick={() => props.onRemoveVertex(region.id, i)}
                      onDblTap={() => props.onRemoveVertex(region.id, i)}
                      onTouchStart={() => startPress(() => props.onRemoveVertex(region.id, i))}
                      onTouchMove={clearPress}
                      onTouchEnd={clearPress}
                    />
                  ))}
                </Group>
              ))}

          {/* the outline being drawn */}
          {draft.length > 0 && (
            <Group listening={false}>
              <Line
                points={flatten(draft)}
                stroke={labelInfo(props.drawLabel).color}
                strokeWidth={2}
                strokeScaleEnabled={false}
                dash={[6, 4]}
              />
              {draft.map((p, i) => (
                <Circle key={i} x={p[0]} y={p[1]} radius={handle * 0.7} fill={labelInfo(props.drawLabel).color} />
              ))}
            </Group>
          )}

          {/* "find the parts": what was found, dashed, until it is added */}
          {props.suggestions && (
            <Group listening={false}>
              {props.suggestions.items.map((item) => {
                const color = labelInfo(item.label).color
                const closed = labelInfo(item.label).kind === 'polygon'
                const picked = props.suggestions?.highlight === item.index
                const strong = item.ticked || picked
                return (
                  <Group key={`found-${item.index}`} opacity={strong ? 1 : 0.45}>
                    <Line
                      points={flatten(item.points)}
                      closed={closed}
                      stroke="#ffffff"
                      strokeWidth={picked ? 7 : 5}
                      strokeScaleEnabled={false}
                      opacity={0.7}
                    />
                    <Line
                      points={flatten(item.points)}
                      closed={closed}
                      fill={closed ? `${color}${picked ? '66' : item.ticked ? '33' : '14'}` : undefined}
                      stroke={color}
                      strokeWidth={picked ? 4.5 : 3}
                      strokeScaleEnabled={false}
                      dash={[10, 6]}
                    />
                  </Group>
                )
              })}
            </Group>
          )}

          {/* "outline with help": the suggestion, the box and the clicks */}
          {props.assist && (
            <Group listening={false}>
              {props.assist.preview && (
                <Line
                  points={flatten(props.assist.preview)}
                  closed
                  fill={`${labelInfo(props.drawLabel).color}44`}
                  stroke={labelInfo(props.drawLabel).color}
                  strokeWidth={2.5}
                  strokeScaleEnabled={false}
                  dash={[8, 5]}
                />
              )}
              {props.assist.box && (
                <Line
                  points={[
                    props.assist.box[0], props.assist.box[1], props.assist.box[2], props.assist.box[1],
                    props.assist.box[2], props.assist.box[3], props.assist.box[0], props.assist.box[3],
                  ]}
                  closed
                  stroke="#0f172a"
                  strokeWidth={2}
                  strokeScaleEnabled={false}
                  dash={[4, 4]}
                />
              )}
              {props.assist.corner && (
                <Circle x={props.assist.corner[0]} y={props.assist.corner[1]} radius={handle * 0.8} fill="#0f172a" />
              )}
              {props.assist.clicks.map((c, i) => (
                <Circle
                  key={`click-${i}`}
                  x={c.x}
                  y={c.y}
                  radius={handle * 0.8}
                  fill={c.label === 1 ? '#15803d' : '#b91c1c'}
                  stroke="#ffffff"
                  strokeWidth={2}
                  strokeScaleEnabled={false}
                />
              ))}
            </Group>
          )}

          {/* walls */}
          {mode === 'measure' &&
            planes.map((plane) => {
              const corners = live?.planeId === plane.id ? live.corners : plane.corners
              const selected = plane.id === selectedPlaneId
              return (
                <Group key={plane.id}>
                  <Line
                    points={flatten(corners)}
                    closed
                    fill={selected ? 'rgba(15,118,110,0.18)' : 'rgba(15,23,42,0.10)'}
                    stroke={selected ? '#0f766e' : '#334155'}
                    strokeWidth={selected ? 3 : 2}
                    strokeScaleEnabled={false}
                    dash={[8, 5]}
                    onClick={() => props.onSelectPlane(plane.id)}
                    onTap={() => props.onSelectPlane(plane.id)}
                  />
                  {(plane.calibration?.references ?? []).map((ref, i) => (
                    <Group key={`ref-${i}`} listening={false}>
                      <Line points={[...ref.p1, ...ref.p2]} stroke="#f59e0b" strokeWidth={3} strokeScaleEnabled={false} />
                      <Circle x={ref.p1[0]} y={ref.p1[1]} radius={handle * 0.5} fill="#f59e0b" />
                      <Circle x={ref.p2[0]} y={ref.p2[1]} radius={handle * 0.5} fill="#f59e0b" />
                    </Group>
                  ))}
                  {selected &&
                    corners.map((c, i) => (
                      <Group key={`c-${i}`}>
                        <Circle
                          x={c[0]}
                          y={c[1]}
                          radius={handle * 1.1}
                          fill="#ffffff"
                          stroke="#0f766e"
                          strokeWidth={2.5}
                          strokeScaleEnabled={false}
                          draggable={tool === 'select'}
                          onDragMove={(e) => {
                            const next = corners.map((q) => [...q] as Point)
                            next[i] = [e.target.x(), e.target.y()]
                            setLive({ planeId: plane.id, corners: next })
                          }}
                          onDragEnd={(e) => {
                            const next = corners.map((q) => [...q] as Point)
                            next[i] = [
                              Math.min(Math.max(e.target.x(), 0), imageWidth),
                              Math.min(Math.max(e.target.y(), 0), imageHeight),
                            ]
                            setLive(null)
                            props.onPlaneCorners(plane.id, next)
                          }}
                        />
                      </Group>
                    ))}
                </Group>
              )
            })}

          {referenceStart && (
            <Circle x={referenceStart[0]} y={referenceStart[1]} radius={handle * 0.7} fill="#f59e0b" listening={false} />
          )}
        </Layer>
      </Stage>
      <p className="sr-only">
        Drag the white handles to change a shape. Double-click a handle to delete it.
        {draft.length > 1 && ` Drawing: ${Math.round(distance(draft[0], draft[draft.length - 1]))} pixels so far.`}
      </p>
    </div>
  )
}
