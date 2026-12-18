import { useMemo } from 'react'

import type { ImageItem } from '../../api/images'
import { labelInfo, type Point } from '../../lib/geometry'
import type { EditorRegion } from '../../lib/editorState'
import { centroid, pathOf, pathWithHoles } from '../../lib/overlay'
import { Skeleton } from '../../ui'
import { PhotoFrame } from '../PhotoFrame'

/** What the photo needs to know about a part of the house that can take a material. */
export interface PartView {
  key: string
  name: string
  label: string
  /** The colour on show (the one picked, or the material's swatch); null when nothing is chosen. */
  colour: string | null
  materialName: string | null
}

interface MaterialsPhotoProps {
  image: ImageItem
  /** The outlines on this photo; undefined while they load. */
  regions: EditorRegion[] | undefined
  /** The parts that can take a material, by the id of their outline. */
  parts: Map<string, PartView>
  /** The part under the mouse or the pointer, or in focus in the list. */
  hovered: string | null
  /** The part being chosen for. */
  selected: string | null
  onHover: (key: string | null) => void
  onSelect: (key: string) => void
}

const OPENINGS = new Set(['window', 'door', 'gate', 'occluder'])
const FILL_OPACITY = 0.55
const BRAND = '#2B59C3'

/**
 * The photo with the chosen colours laid over each outlined part. A part with no material is
 * outlined with a dashed line; the one under the pointer or being chosen for is drawn heavier.
 * Everything here is also in the list next to it, so the drawing is a convenience, not the only way.
 */
export function MaterialsPhoto({ image, regions, parts, hovered, selected, onHover, onSelect }: MaterialsPhotoProps) {
  const drawn = useMemo(() => {
    const sorted = [...(regions ?? [])].sort((a, b) => a.z_order - b.z_order)
    const openings = sorted.filter((r) => OPENINGS.has(r.label) && !parts.has(r.id) && r.points.length >= 3)
    return {
      parts: sorted.filter((r) => parts.has(r.id)),
      // Windows and doors without a material are shown thinly so the tint is read as "around them".
      others: openings,
      openingShapes: openings.map((r) => r.points),
    }
  }, [regions, parts])

  const centre = (key: string | null): { left: string; top: string; text: string } | null => {
    if (!key) return null
    const region = drawn.parts.find((r) => parts.get(r.id)?.key === key)
    const view = region ? parts.get(region.id) : undefined
    if (!region || !view) return null
    const [x, y] = centroid(region.points)
    return {
      left: `${(x / image.width) * 100}%`,
      top: `${(y / image.height) * 100}%`,
      text: view.materialName ? `${view.name}: ${view.materialName}` : `${view.name}: no material`,
    }
  }
  const chip = centre(hovered ?? selected)

  return (
    <PhotoFrame aspect={image.width / image.height}>
      <img
        src={image.urls.working}
        alt={`Photo of the ${image.side ?? 'house'}`}
        draggable={false}
        className="absolute inset-0 size-full object-fill"
      />
      {regions === undefined ? (
        <Skeleton className="absolute inset-x-6 top-6 h-8 w-40 opacity-70" />
      ) : (
        <svg
          viewBox={`0 0 ${image.width} ${image.height}`}
          preserveAspectRatio="none"
          className="absolute inset-0 size-full"
          role="img"
          aria-label="The parts of the house, coloured with the materials chosen"
        >
          {drawn.others.map((r) => (
            <path
              key={r.id}
              d={pathOf(r.points, true)}
              fill="none"
              stroke="#ffffff"
              strokeOpacity={0.75}
              strokeWidth={1.5}
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
          ))}
          {drawn.parts.map((r) => {
            const view = parts.get(r.id) as PartView
            const isPolyline = r.geometry_type === 'polyline'
            const active = view.key === selected
            const lifted = active || view.key === hovered
            const outline = labelInfo(r.label).color
            const d = isPolyline ? pathOf(r.points as Point[], false) : pathWithHoles(r.points, drawn.openingShapes)
            const shared = {
              d,
              fillRule: 'evenodd' as const,
              vectorEffect: 'non-scaling-stroke' as const,
              strokeLinejoin: 'round' as const,
              strokeLinecap: 'round' as const,
            }
            return (
              <g
                key={r.id}
                data-part={view.key}
                className="cursor-pointer"
                // a finger has no "over": only a mouse or pen highlights
                onPointerEnter={(e) => e.pointerType !== 'touch' && onHover(view.key)}
                onPointerLeave={() => onHover(null)}
                onClick={() => onSelect(view.key)}
              >
                {/* a light under-line so the outline reads on a dark or a bright photo */}
                <path {...shared} fill="none" stroke="#ffffff" strokeWidth={active ? 7 : lifted ? 6 : 4} strokeOpacity={0.85} />
                <path
                  {...shared}
                  data-state={view.colour ? 'filled' : 'empty'}
                  fill={isPolyline ? 'none' : (view.colour ?? '#ffffff')}
                  fillOpacity={isPolyline ? 0 : view.colour ? (lifted ? FILL_OPACITY + 0.2 : FILL_OPACITY) : lifted ? 0.25 : 0.06}
                  stroke={active ? BRAND : view.colour && isPolyline ? view.colour : outline}
                  strokeWidth={isPolyline && view.colour ? 5 : active ? 4 : lifted ? 3 : 2}
                  strokeDasharray={view.colour ? undefined : '7 5'}
                />
              </g>
            )
          })}
        </svg>
      )}
      {chip && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute max-w-[80%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink/90 px-2.5 py-1 text-label font-medium whitespace-nowrap text-white"
          style={{ left: chip.left, top: chip.top }}
        >
          {chip.text}
        </span>
      )}
    </PhotoFrame>
  )
}
