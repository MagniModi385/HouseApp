import { ChevronDown, Eye, EyeOff, Trash } from 'lucide-react'

import type { EditorPlane, EditorRegion } from '../lib/editorState'
import {
  LABELS,
  defaultAttributes,
  fromDisplayLength,
  lengthUnit,
  toDisplayLength,
  type DisplayUnits,
} from '../lib/geometry'
import { Badge, Button, Card, CardBody, Checkbox, Field, Input, Select, Swatch, cn } from '../ui'
import { MoreOptions } from './MoreOptions'

interface Props {
  regions: EditorRegion[]
  planes: EditorPlane[]
  selectedId: string | null
  hiddenLabels: Set<string>
  units: DisplayUnits
  onSelect: (id: string | null) => void
  onPatch: (id: string, patch: Partial<EditorRegion>) => void
  onDelete: (id: string) => void
  onMoveZ: (id: string, delta: number) => void
  onToggleLabel: (label: string) => void
}

function AttributeFields({
  region,
  units,
  onChange,
}: {
  region: EditorRegion
  units: DisplayUnits
  onChange: (attributes: Record<string, unknown>) => void
}) {
  const attrs = region.attributes
  const set = (key: string, value: unknown) => onChange({ ...attrs, [key]: value })
  const lengthField = (key: string, label: string, min = 0) => (
    <Field label={`${label} (${lengthUnit(units)})`}>
      <Input
        type="number"
        min={min}
        step="0.1"
        value={Number(toDisplayLength(Number(attrs[key] ?? 0), units).toFixed(2))}
        onChange={(e) => {
          const typed = Number(e.target.value)
          if (Number.isFinite(typed)) set(key, Number(fromDisplayLength(typed, units).toFixed(3)))
        }}
      />
    </Field>
  )
  const checkbox = (key: string, label: string, description?: string) => (
    <Checkbox
      label={label}
      description={description}
      checked={Boolean(attrs[key])}
      onChange={(e) => set(key, e.target.checked)}
    />
  )

  switch (region.label) {
    case 'window':
    case 'door':
    case 'gate':
      return (
        <>
          {checkbox(
            'treat_as_opening',
            'Cut it out of the wall area',
            'Leave this ticked for a real opening, so it is not painted.',
          )}
        </>
      )
    case 'balcony':
      return <>{lengthField('soffit_depth_m', 'Depth of the underside, if it is painted')}</>
    case 'parapet':
    case 'compound_wall':
      return <>{checkbox('both_sides', 'Count both sides')}</>
    case 'pillar':
      return (
        <>
          <Field label="Shape">
            <Select value={String(attrs.shape ?? 'square')} onChange={(e) => set('shape', e.target.value)}>
              <option value="square">Square</option>
              <option value="round">Round</option>
            </Select>
          </Field>
          {attrs.shape !== 'round' && (
            <Field label="Faces you can paint">
              <Select
                value={Number(attrs.exposed_faces ?? 4)}
                onChange={(e) => set('exposed_faces', Number(e.target.value))}
              >
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </>
      )
    case 'railing':
      return <>{lengthField('height_m', 'Railing height', 0.1)}</>
    case 'roof_edge':
      return <>{lengthField('fascia_height_m', 'Height of the edge board', 0.05)}</>
    case 'occluder':
      return (
        <Field label="What is in front?">
          <Select value={String(attrs.kind ?? 'tree')} onChange={(e) => set('kind', e.target.value)}>
            <option value="tree">Tree</option>
            <option value="vehicle">Vehicle</option>
            <option value="person">Person</option>
            <option value="pole">Pole</option>
          </Select>
        </Field>
      )
    default:
      return null
  }
}

/** The eye: shows or hides every outline of one kind on the photo. A checkbox, so it never reads as an outline button. */
function VisibilityToggle({ name, shown, onChange }: { name: string; shown: boolean; onChange: () => void }) {
  return (
    <label
      className={cn(
        'relative inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-control text-ink-soft hover:bg-line hover:text-ink sm:size-9',
        'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand',
      )}
      title={shown ? `Hide ${name}` : `Show ${name}`}
    >
      <input
        type="checkbox"
        aria-label={`Show ${name}`}
        checked={shown}
        onChange={onChange}
        className="peer sr-only"
      />
      {shown ? <Eye aria-hidden="true" className="size-5" /> : <EyeOff aria-hidden="true" className="size-5" />}
    </label>
  )
}

/** One outline in the list. Its name is the kind of part, so the button reads "Wall" or "Window". */
function OutlineRow({
  name,
  color,
  hidden,
  selected,
  index,
  onSelect,
}: {
  name: string
  /** Shown as a chip in front of the name; null when a heading above already carries it. */
  color: string | null
  hidden: boolean
  selected: boolean
  /** The number of this outline among several of its kind. */
  index: number | null
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        'flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-control border px-3 text-left text-body transition-colors sm:min-h-9',
        index !== null && 'w-full pl-9',
        selected
          ? 'border-brand bg-brand-tint font-medium text-brand-strong'
          : 'border-transparent text-ink hover:bg-canvas',
        hidden && !selected && 'text-ink-soft',
      )}
    >
      {color && <Swatch hex={color} />}
      <span>{name}</span>
      {hidden && <span className="text-small font-normal text-ink-faint">Hidden</span>}
      {index !== null && (
        <span aria-hidden="true" className="ml-auto text-small font-normal text-ink-faint">
          {index}
        </span>
      )}
    </button>
  )
}

export function RegionPanel(props: Props) {
  const { regions, planes, selectedId, hiddenLabels, units } = props
  const selected = regions.find((r) => r.id === selectedId) ?? null
  const used = LABELS.filter((l) => regions.some((r) => r.label === l.id))
  const sorted = [...regions].sort((a, b) => b.z_order - a.z_order)

  return (
    <div className="space-y-4">
      {selected && (
        <Card as="section" aria-label="Selected outline">
          <CardBody className="space-y-3 sm:py-4">
            <div className="flex items-end gap-3">
              <Field label="What is it?" className="min-w-0 flex-1">
                <Select
                  value={selected.label}
                  onChange={(e) =>
                    props.onPatch(selected.id, {
                      label: e.target.value,
                      attributes: defaultAttributes(e.target.value),
                    })
                  }
                >
                  {LABELS.filter((l) => l.kind === selected.geometry_type).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button
                variant="ghost"
                className="text-bad! hover:bg-bad-tint! hover:text-bad-strong!"
                icon={<Trash className="size-4" />}
                onClick={() => props.onDelete(selected.id)}
              >
                Delete outline
              </Button>
            </div>
            <MoreOptions label="More options">
              <AttributeFields
                region={selected}
                units={units}
                onChange={(attributes) => props.onPatch(selected.id, { attributes })}
              />
              {planes.length > 0 && (
                <Field label="Which wall is it on?">
                  <Select
                    value={selected.plane_id ?? ''}
                    onChange={(e) => props.onPatch(selected.id, { plane_id: e.target.value || null })}
                  >
                    <option value="">Decide for me</option>
                    {planes.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => props.onMoveZ(selected.id, 1)}>
                  Bring forward
                </Button>
                <Button size="sm" onClick={() => props.onMoveZ(selected.id, -1)}>
                  Send back
                </Button>
              </div>
            </MoreOptions>
          </CardBody>
        </Card>
      )}

      {regions.length === 0 ? (
        <p className="px-1 text-small text-ink-soft">
          No outlines yet. Choose Wall, Window or Door above, then click around it on the photo.
        </p>
      ) : (
        <Card as="section" aria-label="Outlines">
          <details className="group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-card px-4 text-body font-medium text-ink-soft select-none hover:text-ink sm:px-6 [&::-webkit-details-marker]:hidden">
              Outlines on this photo
              <Badge>{regions.length}</Badge>
              <ChevronDown aria-hidden="true" className="ml-auto size-4 transition-transform group-open:rotate-180" />
            </summary>
            <p className="px-4 pb-1 text-small text-ink-soft sm:px-6">
              Pick one to change it. The eye shows or hides a kind of part.
            </p>
            <ul className="max-h-72 divide-y divide-line overflow-y-auto border-t border-line">
              {used.map((l) => {
                const rows = sorted.filter((r) => r.label === l.id)
                const hidden = hiddenLabels.has(l.id)
                const toggle = (
                  <VisibilityToggle name={l.name} shown={!hidden} onChange={() => props.onToggleLabel(l.id)} />
                )
                const row = (region: EditorRegion, index: number | null) => (
                  <OutlineRow
                    key={region.id}
                    name={l.name}
                    color={index === null ? l.color : null}
                    hidden={hidden}
                    selected={region.id === selectedId}
                    index={index}
                    onSelect={() => props.onSelect(region.id)}
                  />
                )
                // One outline of a kind: the row carries the colour and the eye. Several: a heading with both.
                if (rows.length === 1) {
                  return (
                    <li key={l.id} className="flex items-center gap-1 px-2 py-0.5 sm:px-4">
                      {row(rows[0], null)}
                      {toggle}
                    </li>
                  )
                }
                return (
                  <li key={l.id} className="px-2 py-0.5 sm:px-4">
                    <div className="flex items-center gap-2 pl-3">
                      <Swatch hex={l.color} />
                      <span className="min-w-0 flex-1 truncate text-label font-medium text-ink">{l.name}</span>
                      <Badge>{rows.length}</Badge>
                      {toggle}
                    </div>
                    <ul className="space-y-0.5 pb-1">
                      {rows.map((region, index) => (
                        <li key={region.id}>{row(region, index + 1)}</li>
                      ))}
                    </ul>
                  </li>
                )
              })}
            </ul>
          </details>
        </Card>
      )}
    </div>
  )
}
