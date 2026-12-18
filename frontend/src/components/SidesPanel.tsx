import { useState } from 'react'

import type { SideInfo } from '../api/geometry'
import { fromDisplayLength, lengthUnit, toDisplayLength, type DisplayUnits } from '../lib/geometry'
import { inputClass } from './FormField'

const SIDE_LABELS: Record<string, string> = {
  front: 'Front',
  left: 'Left side',
  right: 'Right side',
  rear: 'Back',
}

const MODES: { id: SideInfo['mode']; label: string }[] = [
  { id: 'photo', label: 'Measure from its photo' },
  { id: 'copy', label: 'Same as another side' },
  { id: 'manual', label: 'I will type its size' },
  { id: 'excluded', label: 'Leave it out' },
]

interface Props {
  sides: SideInfo[]
  units: DisplayUnits
  busy: boolean
  onChange: (sideId: string, changes: Partial<SideInfo>) => void
}

function ManualSize({ side, units, onChange }: { side: SideInfo; units: DisplayUnits; onChange: Props['onChange'] }) {
  const [width, setWidth] = useState(side.manual_width_m ? String(toDisplayLength(side.manual_width_m, units).toFixed(1)) : '')
  const [height, setHeight] = useState(side.manual_height_m ? String(toDisplayLength(side.manual_height_m, units).toFixed(1)) : '')
  const [openings, setOpenings] = useState(
    side.manual_openings_m2 != null ? String(side.manual_openings_m2) : '',
  )
  const unit = lengthUnit(units)
  const commit = () => {
    const w = Number(width)
    const h = Number(height)
    if (w > 0 && h > 0) {
      onChange(side.id, {
        manual_width_m: Number(fromDisplayLength(w, units).toFixed(3)),
        manual_height_m: Number(fromDisplayLength(h, units).toFixed(3)),
        manual_openings_m2: openings === '' ? 0 : Number(openings),
      })
    }
  }
  return (
    <div className="mt-2 grid grid-cols-3 gap-2">
      <div>
        <label className="block text-xs text-slate-700" htmlFor={`mw-${side.id}`}>
          Width ({unit})
        </label>
        <input id={`mw-${side.id}`} type="number" min={0} step="0.1" className={`${inputClass} py-1`}
          value={width} onChange={(e) => setWidth(e.target.value)} onBlur={commit} />
      </div>
      <div>
        <label className="block text-xs text-slate-700" htmlFor={`mh-${side.id}`}>
          Height ({unit})
        </label>
        <input id={`mh-${side.id}`} type="number" min={0} step="0.1" className={`${inputClass} py-1`}
          value={height} onChange={(e) => setHeight(e.target.value)} onBlur={commit} />
      </div>
      <div>
        <label className="block text-xs text-slate-700" htmlFor={`mo-${side.id}`}>
          Windows and doors (m²)
        </label>
        <input id={`mo-${side.id}`} type="number" min={0} step="0.1" className={`${inputClass} py-1`}
          value={openings} onChange={(e) => setOpenings(e.target.value)} onBlur={commit} />
      </div>
    </div>
  )
}

export function SidesPanel({ sides, units, busy, onChange }: Props) {
  return (
    <section aria-label="Sides of the house" className="space-y-3">
      <h3 className="text-sm font-semibold text-slate-900">Every side of the house</h3>
      <p className="text-xs text-slate-600">
        A photo shows one or two sides. Say what to do with each side, so nothing is left out by accident.
      </p>
      <ul className="space-y-3">
        {sides.map((side) => (
          <li key={side.id} className="rounded border border-slate-200 bg-white p-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="w-24 text-sm font-medium text-slate-900">{SIDE_LABELS[side.name] ?? side.name}</span>
              <label className="sr-only" htmlFor={`mode-${side.id}`}>
                What to do with the {SIDE_LABELS[side.name] ?? side.name}
              </label>
              <select
                id={`mode-${side.id}`}
                className={`${inputClass} max-w-xs py-1`}
                value={side.mode}
                disabled={busy}
                onChange={(e) => {
                  const mode = e.target.value as SideInfo['mode']
                  const source = sides.find((s) => s.id !== side.id && s.mode !== 'copy')
                  onChange(side.id, {
                    mode,
                    ...(mode === 'copy' ? { copy_of_side_id: side.copy_of_side_id ?? source?.id ?? null } : {}),
                  })
                }}
              >
                {MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
              <span className="text-xs text-slate-600">
                {side.image_count} {side.image_count === 1 ? 'photo' : 'photos'}
              </span>
            </div>
            {side.mode === 'copy' && (
              <div className="mt-2">
                <label className="block text-xs text-slate-700" htmlFor={`copy-${side.id}`}>
                  Copy of
                </label>
                <select
                  id={`copy-${side.id}`}
                  className={`${inputClass} max-w-xs py-1`}
                  value={side.copy_of_side_id ?? ''}
                  disabled={busy}
                  onChange={(e) => onChange(side.id, { mode: 'copy', copy_of_side_id: e.target.value || null })}
                >
                  <option value="">Choose a side</option>
                  {sides
                    .filter((s) => s.id !== side.id && s.mode !== 'copy')
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {SIDE_LABELS[s.name] ?? s.name}
                      </option>
                    ))}
                </select>
              </div>
            )}
            {side.mode === 'manual' && <ManualSize key={`${side.id}-${side.manual_width_m}`} side={side} units={units} onChange={onChange} />}
          </li>
        ))}
      </ul>
    </section>
  )
}
