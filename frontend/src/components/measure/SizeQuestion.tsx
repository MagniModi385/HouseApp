import { ArrowLeftRight, ArrowUpDown, DoorOpen, Ruler, Trash } from 'lucide-react'

import type { CalibrationSpec, EditorPlane, EditorRegion, Reference } from '../../lib/editorState'
import { fromDisplayLength, lengthUnit, toDisplayLength, type DisplayUnits } from '../../lib/geometry'
import { Button, Card, CardBody, CardHeader, Field, Input, Notice } from '../../ui'
import { MoreOptions } from '../MoreOptions'

// India: a main door is about 3 ft x 7 ft (D1). Sample default.
const DEFAULT_DOOR_W_M = 0.91
const DEFAULT_DOOR_H_M = 2.13

/** How a way of giving the size looks while it is the one in use. */
const IN_USE = 'border-brand! bg-brand-tint! text-brand-strong!'

const doorSize = (units: DisplayUnits) => (units === 'imperial' ? '3 ft × 7 ft' : '0.91 m × 2.13 m')

type Way = 'type' | 'door' | 'length'

/** How the size is being given, from what is saved on the wall. Typing is the way unless told otherwise. */
function wayOf(spec: CalibrationSpec | null): Way {
  if (spec?.method === 'B-default') return 'door'
  if (spec?.method === 'B-measured' || spec?.method === 'C') return 'length'
  return 'type'
}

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

/** The line a person still has to mark: any direction for a wall seen straight on, across then up for a steep one. */
function lineToMark(plane: EditorPlane, references: Reference[]): Reference['axis'] | 'any' | null {
  if (!plane.oblique) return references.length < 1 ? 'any' : null
  if (!references.some((r) => r.axis === 'horizontal')) return 'horizontal'
  if (!references.some((r) => r.axis === 'vertical')) return 'vertical'
  return null
}

interface Props {
  plane: EditorPlane
  /** The door outlined on this wall, if there is one. */
  door: EditorRegion | null
  units: DisplayUnits
  /** The photo is waiting for two clicks along a known length. */
  marking: boolean
  /** What is missing from the size, shown after a save was tried. */
  problem?: string | null
  onChange: (calibration: CalibrationSpec | null) => void
  onStartMarking: (axis: Reference['axis'] | 'any') => void
  onCancelMarking: () => void
}

/** The one question of the Measure step: how big is the wall? Typing its width and height is the way. */
export function SizeQuestion({ plane, door, units, marking, problem, onChange, onStartMarking, onCancelMarking }: Props) {
  const spec = plane.calibration
  const way = wayOf(spec)
  const unit = lengthUnit(units)
  const refs = spec?.references ?? []
  const next = lineToMark(plane, refs)

  const show = (m: number | null | undefined) => (m == null ? '' : Number(toDisplayLength(m, units).toFixed(2)))
  const parse = (text: string): number | null => {
    const n = Number(text)
    return text !== '' && Number.isFinite(n) && n > 0 ? Number(fromDisplayLength(n, units).toFixed(4)) : null
  }
  const typed = (patch: { width_m?: number | null; height_m?: number | null }) => {
    const next = {
      width_m: spec?.method === 'A' ? spec.width_m : null,
      height_m: spec?.method === 'A' ? spec.height_m : null,
      ...patch,
    }
    // both boxes emptied: nothing is given any more
    onChange(next.width_m == null && next.height_m == null ? null : { method: 'A', references: [], ...next })
  }
  const setLength = (i: number, length_m: number) =>
    onChange({ ...(spec as CalibrationSpec), references: refs.map((r, k) => (k === i ? { ...r, length_m } : r)) })

  const lengthMethod: CalibrationSpec['method'] = plane.oblique ? 'B-measured' : 'C'
  const markFirst = () => {
    const keep = spec?.method === lengthMethod ? refs : []
    onChange({ method: lengthMethod, width_m: null, height_m: null, references: keep })
    const wanted = lineToMark(plane, keep)
    if (wanted) onStartMarking(wanted)
  }
  const markAnother = () => {
    if (next) onStartMarking(next)
  }
  const backToTyping = () => {
    onCancelMarking()
    onChange(null)
  }

  return (
    <Card as="section" aria-label="How big is the wall?">
      <CardHeader
        as="h3"
        title="How big is the wall?"
        description={`Type the real size of ${plane.name}. Everything on it is worked out from this.`}
      />
      <CardBody className="space-y-3 sm:pt-4">
        {way === 'type' && (
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Width (${unit})`}>
              <Input
                type="number"
                min={0}
                step="0.1"
                inputMode="decimal"
                value={show(spec?.method === 'A' ? spec.width_m : null)}
                onChange={(e) => typed({ width_m: parse(e.target.value) })}
              />
            </Field>
            <Field label={`Height (${unit})`}>
              <Input
                type="number"
                min={0}
                step="0.1"
                inputMode="decimal"
                value={show(spec?.method === 'A' ? spec.height_m : null)}
                onChange={(e) => typed({ height_m: parse(e.target.value) })}
              />
            </Field>
          </div>
        )}

        {problem && (
          <Notice tone="bad" role="alert" title="The size is not finished">
            {problem}
          </Notice>
        )}

        <MoreOptions label="I do not know the size" defaultOpen={way !== 'type'} className="border-t border-line pt-1">
          <div className="grid gap-3">
            <div>
              <Button
                fullWidth
                aria-pressed={way === 'door'}
                className={way === 'door' ? IN_USE : undefined}
                disabled={!door}
                icon={<DoorOpen className="size-4" />}
                onClick={() => {
                  if (!door) return
                  onCancelMarking()
                  onChange({ method: 'B-default', width_m: null, height_m: null, references: doorReferences(door) })
                }}
              >
                Use my door as the ruler
              </Button>
              <p className="mt-1 text-small text-ink-soft">
                {door
                  ? `Takes the door to be about ${doorSize(units)}. A rough guess.`
                  : 'Outline a door on this wall in step 3 to use this.'}
              </p>
            </div>
            <div>
              <Button
                fullWidth
                aria-pressed={way === 'length'}
                className={way === 'length' ? IN_USE : undefined}
                icon={<Ruler className="size-4" />}
                onClick={markFirst}
              >
                Mark a length I know
              </Button>
              <p className="mt-1 text-small text-ink-soft">For example a door or a window you have measured.</p>
            </div>
          </div>

          {way === 'door' && (
            <Notice tone="warn" title="The result is only as good as the door is standard">
              We take the door to be about {doorSize(units)}. If yours is wider or taller, every area on this wall is
              off with it: in a real-photo check, a wide, non-standard door gave an area about 30% off. The percentage
              shown with the result is for the method, not for a wrongly typed length: a height typed 15% too low gave
              an area about 13% too small.
            </Notice>
          )}

          {way === 'length' && (
            <div className="space-y-3">
              {plane.oblique && (
                <Notice tone="warn">
                  This wall is seen from a steep angle. Mark two lengths you know: one across and one up.
                </Notice>
              )}
              {refs.length > 0 && (
                <ul className="space-y-2">
                  {refs.map((ref, i) => {
                    const across = ref.axis === 'horizontal'
                    const Icon = across ? ArrowLeftRight : ArrowUpDown
                    return (
                      <li
                        key={i}
                        className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-control border border-line bg-canvas p-3"
                      >
                        <span className="flex items-center gap-2 text-body font-medium text-ink">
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
                            inputMode="decimal"
                            value={ref.length_m > 0 ? show(ref.length_m) : ''}
                            onChange={(e) => {
                              const m = parse(e.target.value)
                              if (m !== null) setLength(i, m)
                            }}
                          />
                        </div>
                        <span className="text-body text-ink-soft">{unit}</span>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="ml-auto"
                          icon={<Trash className="size-4" />}
                          onClick={() => onChange({ ...(spec as CalibrationSpec), references: refs.filter((_, k) => k !== i) })}
                        >
                          Remove
                        </Button>
                      </li>
                    )
                  })}
                </ul>
              )}
              {marking ? (
                <Notice
                  tone="info"
                  role="status"
                  action={
                    <Button size="sm" onClick={onCancelMarking}>
                      Cancel
                    </Button>
                  }
                >
                  Click two points on the photo along the length you know.
                </Notice>
              ) : (
                next && (
                  <Button icon={<Ruler className="size-4" />} onClick={markAnother}>
                    {next === 'horizontal' ? 'Mark a length across' : next === 'vertical' ? 'Mark a length up' : 'Mark a length'}
                  </Button>
                )
              )}
            </div>
          )}

          {way !== 'type' && (
            <Button size="sm" variant="ghost" onClick={backToTyping}>
              Type the width and height instead
            </Button>
          )}
        </MoreOptions>
      </CardBody>
    </Card>
  )
}
