import { ArrowLeftRight, ArrowUpDown, Trash } from 'lucide-react'
import type { CalibrationSpec, EditorPlane, EditorRegion, Reference } from '../lib/editorState'
import { fromDisplayLength, lengthUnit, toDisplayLength, type DisplayUnits } from '../lib/geometry'
import { Button, Card, CardBody, CardHeader, Field, Input, Notice, cn } from '../ui'

type Method = CalibrationSpec['method']

// India: a main door is about 3 ft x 7 ft (D1). Sample default, editable.
const DEFAULT_DOOR_W_M = 0.91
const DEFAULT_DOOR_H_M = 2.13

const doorSize = (units: DisplayUnits) => (units === 'imperial' ? '3 ft × 7 ft' : '0.91 m × 2.13 m')

const methods = (units: DisplayUnits): { id: Method; title: string; help: string }[] => [
  { id: 'A', title: 'I know the wall\u2019s width and height', help: 'Most accurate (about ±3% each way).' },
  { id: 'B-measured', title: 'I measured one length across and one up', help: 'For example a door you measured (about ±5%).' },
  { id: 'B-default', title: 'Use a standard door as the ruler', help: `About ${doorSize(units)}. Rough (about ±10%).` },
  { id: 'C', title: 'I know just one length', help: 'Roughest (about ±15%). Not for walls seen from a steep angle.' },
]

interface Props {
  plane: EditorPlane
  regions: EditorRegion[]
  units: DisplayUnits
  pendingAxis: Reference['axis'] | null
  /** What is missing from this scale, shown after a save was tried. */
  problem?: string | null
  /** The scale is saved and the outlines on this wall are measured. */
  saved?: boolean
  onChange: (calibration: CalibrationSpec | null) => void
  onStartReference: (axis: Reference['axis']) => void
  onCancelReference: () => void
}

const empty = (method: Method): CalibrationSpec => ({ method, width_m: null, height_m: null, references: [] })

function doorReferences(door: EditorRegion): Reference[] {
  const xs = door.points.map((p) => p[0])
  const ys = door.points.map((p) => p[1])
  const left = Math.min(...xs)
  const right = Math.max(...xs)
  const top = Math.min(...ys)
  const bottom = Math.max(...ys)
  return [
    { p1: [left, bottom], p2: [right, bottom], axis: 'horizontal', length_m: DEFAULT_DOOR_W_M },
    { p1: [left, bottom], p2: [left, top], axis: 'vertical', length_m: DEFAULT_DOOR_H_M },
  ]
}

const stepTitleClass = 'mb-2 flex items-center gap-2 text-label font-medium text-ink'

function StepNumber({ n }: { n: number }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-5 items-center justify-center rounded-full bg-ink text-small font-semibold text-white"
    >
      {n}
    </span>
  )
}

/** How to give the size of a wall, one step at a time. */
export function CalibrationPanel({
  plane,
  regions,
  units,
  pendingAxis,
  problem,
  saved,
  onChange,
  onStartReference,
  onCancelReference,
}: Props) {
  const spec = plane.calibration
  const method = spec?.method ?? null
  const door = regions.find((r) => r.label === 'door' && r.plane_id === plane.id) ??
    regions.find((r) => r.label === 'door')
  const unit = lengthUnit(units)
  const show = (m: number | null | undefined) =>
    m == null ? '' : Number(toDisplayLength(m, units).toFixed(2))
  const parse = (text: string): number | null => {
    const n = Number(text)
    return text !== '' && Number.isFinite(n) && n > 0 ? Number(fromDisplayLength(n, units).toFixed(4)) : null
  }
  const update = (patch: Partial<CalibrationSpec>) =>
    onChange({ ...(spec ?? empty('A')), ...patch })
  const setReference = (i: number, patch: Partial<Reference>) =>
    update({ references: (spec?.references ?? []).map((r, k) => (k === i ? { ...r, ...patch } : r)) })

  const maxRefs = method === 'C' ? 1 : 6

  return (
    <Card as="section" aria-label="Scale of this wall">
      <CardHeader
        as="h3"
        title="How big is this wall?"
        description={`Tell us one thing you know about ${plane.name}, so we can turn the photo into real sizes.`}
      />
      <CardBody className="space-y-5 sm:pt-4">
        {plane.oblique && (
          <Notice tone="warn">
            This wall is seen from a steep angle. Give its width and height, or two lengths.
          </Notice>
        )}

        <fieldset>
          <legend className={stepTitleClass}>
            <StepNumber n={1} />
            How do you know the size?
          </legend>
          <div className="space-y-2">
            {methods(units).map((m) => {
              const disabled = m.id === 'C' && plane.oblique
              return (
                <label
                  key={m.id}
                  className={cn(
                    'flex items-start gap-3 rounded-control border p-3 text-body text-ink transition-colors',
                    method === m.id ? 'border-brand bg-brand-tint' : 'border-line-strong bg-surface',
                    disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-canvas',
                    method === m.id && 'hover:bg-brand-tint',
                  )}
                >
                  <input
                    type="radio"
                    name={`method-${plane.id}`}
                    className="mt-0.5 size-5 shrink-0 accent-brand"
                    checked={method === m.id}
                    disabled={disabled}
                    onChange={() => onChange(empty(m.id))}
                  />
                  <span>
                    <span className="font-medium">{m.title}</span>
                    <span className="block text-small text-ink-soft">{m.help}</span>
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>

        {method && (
          <div>
            <p className={stepTitleClass}>
              <StepNumber n={2} />
              Enter what you know
            </p>

            {method === 'A' && (
              <div className="grid grid-cols-2 gap-3">
                <Field label={`Width (${unit})`}>
                  <Input
                    type="number"
                    min={0}
                    step="0.1"
                    value={show(spec?.width_m)}
                    onChange={(e) => update({ width_m: parse(e.target.value) })}
                  />
                </Field>
                <Field label={`Height (${unit})`}>
                  <Input
                    type="number"
                    min={0}
                    step="0.1"
                    value={show(spec?.height_m)}
                    onChange={(e) => update({ height_m: parse(e.target.value) })}
                  />
                </Field>
              </div>
            )}

            {method === 'B-default' && (
              <div className="mb-3 space-y-2">
                <Button disabled={!door} onClick={() => door && update({ references: doorReferences(door) })}>
                  Use my door outline as the ruler
                </Button>
                {!door && (
                  <p className="text-small text-ink-soft">
                    Outline a door in the previous step first, then come back here.
                  </p>
                )}
              </div>
            )}

            {(method === 'B-measured' || method === 'B-default' || method === 'C') && (
              <div className="space-y-3">
                {(spec?.references.length ?? 0) > 0 && (
                  <ul className="space-y-2">
                    {(spec?.references ?? []).map((ref, i) => {
                      const across = ref.axis === 'horizontal'
                      const Icon = across ? ArrowLeftRight : ArrowUpDown
                      return (
                        <li
                          key={i}
                          className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-control border border-line bg-canvas p-3"
                        >
                          <span className="flex w-20 items-center gap-2 text-body font-medium text-ink">
                            <Icon aria-hidden="true" className="size-4 text-warn" />
                            {across ? 'Across' : 'Up'}
                          </span>
                          <label className="sr-only" htmlFor={`ref-${plane.id}-${i}`}>
                            Real length of the {across ? 'across' : 'upward'} line ({unit})
                          </label>
                          <div className="w-28">
                            <Input
                              id={`ref-${plane.id}-${i}`}
                              type="number"
                              min={0}
                              step="0.05"
                              value={show(ref.length_m)}
                              onChange={(e) => {
                                const m = parse(e.target.value)
                                if (m !== null) setReference(i, { length_m: m })
                              }}
                            />
                          </div>
                          <span className="text-body text-ink-soft">{unit}</span>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="ml-auto"
                            icon={<Trash className="size-4" />}
                            onClick={() => update({ references: (spec?.references ?? []).filter((_, k) => k !== i) })}
                          >
                            Remove
                          </Button>
                        </li>
                      )
                    })}
                  </ul>
                )}
                {pendingAxis ? (
                  <Notice
                    tone="info"
                    role="status"
                    action={
                      <Button size="sm" onClick={onCancelReference}>
                        Cancel
                      </Button>
                    }
                  >
                    Click two points on the photo, {pendingAxis === 'horizontal' ? 'left to right' : 'bottom to top'},
                    along the length you know.
                  </Notice>
                ) : (
                  (spec?.references.length ?? 0) < maxRefs && (
                    <div className="flex flex-wrap gap-2">
                      <Button icon={<ArrowLeftRight className="size-4" />} onClick={() => onStartReference('horizontal')}>
                        Mark a length across
                      </Button>
                      <Button icon={<ArrowUpDown className="size-4" />} onClick={() => onStartReference('vertical')}>
                        Mark a length up
                      </Button>
                    </div>
                  )
                )}
              </div>
            )}
          </div>
        )}

        {method === 'B-default' && (
          <Notice tone="warn" title="The result is only as good as the door is standard">
            We take the door to be about {doorSize(units)}. If yours is wider or taller, every area on this wall is off
            with it: in a real-photo check, a wide, non-standard door gave an area about 30% off. The ± shown is for the
            method, not for a wrongly typed length: a height typed 15% too low gave an area about 13% too small.
          </Notice>
        )}

        {problem && (
          <Notice tone="bad" role="alert" title="This scale is not finished">
            {problem}
          </Notice>
        )}

        {saved && (
          <Notice tone="ok">Scale saved. Outlines on this wall are now measured.</Notice>
        )}

        {method && (
          <Button variant="ghost" size="sm" onClick={() => onChange(null)}>
            Clear the scale
          </Button>
        )}
      </CardBody>
    </Card>
  )
}
