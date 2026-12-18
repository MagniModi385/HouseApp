import { useState } from 'react'

import type { SideInfo } from '../api/geometry'
import { fromDisplayLength, lengthUnit, toDisplayLength, type DisplayUnits } from '../lib/geometry'
import { sideLabel } from '../lib/sides'
import { Badge, Card, CardBody, Field, Input, Select } from '../ui'

const MODES: { id: SideInfo['mode']; label: string }[] = [
  { id: 'photo', label: 'Measure from its photo' },
  { id: 'copy', label: 'Same as another side' },
  { id: 'manual', label: 'I will type its size' },
  { id: 'excluded', label: 'Leave it out' },
]

const modeHint = (side: SideInfo): string => {
  switch (side.mode) {
    case 'photo':
      return side.image_count > 0
        ? 'Measured from the walls you outlined on its photo.'
        : 'There is no photo of this side yet. Add one, or choose another option.'
    case 'copy':
      return 'Uses the same figures as the side you choose below.'
    case 'manual':
      return 'Type the width and height of this side.'
    default:
      return 'Not counted in the totals or the estimate.'
  }
}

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
    <div className="grid gap-3 sm:grid-cols-3">
      <Field label={`Width (${unit})`}>
        <Input type="number" min={0} step="0.1" value={width} onChange={(e) => setWidth(e.target.value)} onBlur={commit} />
      </Field>
      <Field label={`Height (${unit})`}>
        <Input type="number" min={0} step="0.1" value={height} onChange={(e) => setHeight(e.target.value)} onBlur={commit} />
      </Field>
      <Field label="Windows and doors (m²)">
        <Input
          type="number"
          min={0}
          step="0.1"
          value={openings}
          onChange={(e) => setOpenings(e.target.value)}
          onBlur={commit}
        />
      </Field>
    </div>
  )
}

/** What to do with each of the four sides, so nothing is left out by accident. */
export function SidesPanel({ sides, units, busy, onChange }: Props) {
  return (
    <section aria-label="Sides of the house" className="space-y-3">
      <h4 className="text-heading text-ink">Each side of the house</h4>
      <p className="text-body text-ink-soft">
        A photo shows one or two sides. Say what to do with each side, so nothing is left out by accident.
      </p>
      <ul className="space-y-3">
        {sides.map((side) => (
          <Card as="li" key={side.id}>
            <CardBody className="space-y-3 sm:py-4">
              <div className="flex items-center justify-between gap-3">
                <h4 className="text-heading text-ink">{sideLabel(side.name)}</h4>
                <Badge tone={side.image_count > 0 ? 'ok' : 'neutral'}>
                  {side.image_count} {side.image_count === 1 ? 'photo' : 'photos'}
                </Badge>
              </div>
              <Field label={`What to do with the ${sideLabel(side.name)}`} hint={modeHint(side)}>
                <Select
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
                </Select>
              </Field>
              {side.mode === 'copy' && (
                <Field label="Copy of">
                  <Select
                    value={side.copy_of_side_id ?? ''}
                    disabled={busy}
                    onChange={(e) => onChange(side.id, { mode: 'copy', copy_of_side_id: e.target.value || null })}
                  >
                    <option value="">Choose a side</option>
                    {sides
                      .filter((s) => s.id !== side.id && s.mode !== 'copy')
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {sideLabel(s.name)}
                        </option>
                      ))}
                  </Select>
                </Field>
              )}
              {side.mode === 'manual' && (
                <ManualSize key={`${side.id}-${side.manual_width_m}`} side={side} units={units} onChange={onChange} />
              )}
            </CardBody>
          </Card>
        ))}
      </ul>
    </section>
  )
}
