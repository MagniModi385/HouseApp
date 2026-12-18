import type { CalibrationSpec, EditorPlane, EditorRegion, Reference } from '../lib/editorState'
import {
  fromDisplayLength,
  lengthUnit,
  toDisplayLength,
  type DisplayUnits,
} from '../lib/geometry'
import { FormField, inputClass, secondaryButtonClass } from './FormField'

type Method = CalibrationSpec['method']

const METHODS: { id: Method; title: string; help: string }[] = [
  { id: 'A', title: 'I know the wall\u2019s width and height', help: 'Most accurate (about ±3% each way).' },
  { id: 'B-measured', title: 'I measured one length across and one up', help: 'For example a door you measured (about ±5%).' },
  { id: 'B-default', title: 'Use a standard door as the ruler', help: 'About 3 ft × 7 ft. Rough (about ±10%).' },
  { id: 'C', title: 'I know just one length', help: 'Roughest (about ±15%). Not for walls seen from a steep angle.' },
]

// India: a main door is about 3 ft x 7 ft (D1). Sample default, editable.
const DEFAULT_DOOR_W_M = 0.91
const DEFAULT_DOOR_H_M = 2.13

interface Props {
  plane: EditorPlane
  regions: EditorRegion[]
  units: DisplayUnits
  pendingAxis: Reference['axis'] | null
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

export function CalibrationPanel({
  plane,
  regions,
  units,
  pendingAxis,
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
    <section aria-label="Scale of this wall" className="space-y-3">
      <h3 className="text-sm font-semibold text-slate-900">How big is this wall?</h3>
      {plane.oblique && (
        <p className="rounded border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
          This wall is seen from a steep angle. Give its width and height, or two lengths.
        </p>
      )}
      <fieldset className="space-y-2">
        <legend className="sr-only">Method</legend>
        {METHODS.map((m) => (
          <label key={m.id} className="flex items-start gap-2 text-sm text-slate-900">
            <input
              type="radio"
              name={`method-${plane.id}`}
              className="mt-1"
              checked={method === m.id}
              disabled={m.id === 'C' && plane.oblique}
              onChange={() => onChange(empty(m.id))}
            />
            <span>
              {m.title}
              <span className="block text-xs text-slate-600">{m.help}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {method === 'A' && (
        <div className="grid grid-cols-2 gap-3">
          <FormField id={`cal-w-${plane.id}`} label={`Width (${unit})`}>
            <input
              id={`cal-w-${plane.id}`}
              type="number"
              min={0}
              step="0.1"
              className={inputClass}
              value={show(spec?.width_m)}
              onChange={(e) => update({ width_m: parse(e.target.value) })}
            />
          </FormField>
          <FormField id={`cal-h-${plane.id}`} label={`Height (${unit})`}>
            <input
              id={`cal-h-${plane.id}`}
              type="number"
              min={0}
              step="0.1"
              className={inputClass}
              value={show(spec?.height_m)}
              onChange={(e) => update({ height_m: parse(e.target.value) })}
            />
          </FormField>
        </div>
      )}

      {method === 'B-default' && (
        <div className="space-y-2">
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={!door}
            onClick={() => door && update({ references: doorReferences(door) })}
          >
            Use my door outline as the ruler
          </button>
          {!door && (
            <p className="text-sm text-slate-600">
              Outline a door in the previous step first, then come back here.
            </p>
          )}
        </div>
      )}

      {(method === 'B-measured' || method === 'B-default' || method === 'C') && (
        <div className="space-y-2">
          <ul className="space-y-2">
            {(spec?.references ?? []).map((ref, i) => (
              <li key={i} className="flex flex-wrap items-end gap-2 rounded border border-amber-300 bg-amber-50 p-2">
                <span className="text-sm text-slate-900">
                  {ref.axis === 'horizontal' ? 'Across' : 'Up'}
                </span>
                <div>
                  <label className="sr-only" htmlFor={`ref-${plane.id}-${i}`}>
                    Real length of the {ref.axis === 'horizontal' ? 'across' : 'upward'} line ({unit})
                  </label>
                  <input
                    id={`ref-${plane.id}-${i}`}
                    type="number"
                    min={0}
                    step="0.05"
                    className={`${inputClass} w-28 py-1`}
                    value={show(ref.length_m)}
                    onChange={(e) => {
                      const m = parse(e.target.value)
                      if (m !== null) setReference(i, { length_m: m })
                    }}
                  />
                </div>
                <span className="text-sm text-slate-700">{unit}</span>
                <button
                  type="button"
                  className={secondaryButtonClass}
                  onClick={() => update({ references: (spec?.references ?? []).filter((_, k) => k !== i) })}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
          {pendingAxis ? (
            <p role="status" className="text-sm text-slate-800">
              Click two points on the photo, {pendingAxis === 'horizontal' ? 'left to right' : 'bottom to top'}, along the
              length you know.{' '}
              <button type="button" className="text-blue-700 underline" onClick={onCancelReference}>
                Cancel
              </button>
            </p>
          ) : (
            (spec?.references.length ?? 0) < maxRefs && (
              <div className="flex flex-wrap gap-2">
                <button type="button" className={secondaryButtonClass} onClick={() => onStartReference('horizontal')}>
                  Mark a length across
                </button>
                <button type="button" className={secondaryButtonClass} onClick={() => onStartReference('vertical')}>
                  Mark a length up
                </button>
              </div>
            )
          )}
        </div>
      )}

      {method && (
        <button type="button" className="text-sm text-slate-700 underline" onClick={() => onChange(null)}>
          Clear the scale
        </button>
      )}
    </section>
  )
}
