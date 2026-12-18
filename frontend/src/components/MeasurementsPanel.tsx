import type { Measurements, TotalsEntry } from '../api/geometry'
import { LABELS, formatArea, formatBand, formatLength, labelInfo, type DisplayUnits } from '../lib/geometry'

const SIDE_LABELS: Record<string, string> = { front: 'Front', left: 'Left side', right: 'Right side', rear: 'Back' }

const WARNINGS: Record<string, string> = {
  SIDE_HAS_NO_MEASUREMENT: 'No measured wall yet for this side, so it is not in the totals.',
  SIDE_EXCLUDED: 'Left out of the estimate on purpose.',
  PLANE_NOT_CALIBRATED: 'A wall has no scale yet, so its outlines are not measured.',
  PLANE_HAS_NO_SIDE: 'A wall is not linked to a side of the house, so it is not in the totals.',
  COPY_SOURCE_MISSING: 'This side should copy another one, but no side to copy is chosen.',
  MANUAL_SIZE_MISSING: 'Type this side\u2019s width and height.',
  REGION_NOT_ON_A_WALL: 'An outline is not on any wall, so it is not measured.',
  WALL_SIZE_IMPLAUSIBLE: 'A wall is shorter than 1 m or longer than 40 m. Check the width and height you typed.',
  WALL_TOO_TALL_FOR_STOREYS: 'A wall is taller than the number of storeys allows. Check its height, or the storeys in the project details.',
  OPENINGS_TAKE_MOST_OF_THE_WALL: 'Windows and doors take most of a wall. Check that they are outlined correctly.',
  WINDOW_SIZE_IMPLAUSIBLE: 'A window looks unusually large. Check the scale of its wall.',
  DOOR_HEIGHT_ODD: 'A door is much lower or taller than usual (1.5 to 3.6 m). Check the scale of its wall.',
  REGION_TINY: 'An outline is tiny, maybe a stray click. Remove it if it is a mistake.',
}

const order = (label: string) => LABELS.findIndex((l) => l.id === label)

function TotalsTable({ totals, units }: { totals: Record<string, TotalsEntry>; units: DisplayUnits }) {
  const rows = Object.entries(totals).sort((a, b) => order(a[0]) - order(b[0]))
  if (rows.length === 0) return <p className="text-sm text-slate-600">Nothing measured.</p>
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-slate-600">
          <th className="py-1 pr-2 font-medium">Part</th>
          <th className="py-1 pr-2 font-medium">How many</th>
          <th className="py-1 pr-2 font-medium">Area</th>
          <th className="py-1 font-medium">Length</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, t]) => (
          <tr key={label} className="border-t border-slate-200">
            <td className="py-1 pr-2">{labelInfo(label).name}</td>
            <td className="py-1 pr-2">{t.count}</td>
            <td className="py-1 pr-2">
              {formatArea(t.area_m2, units)}{' '}
              <span className="text-xs text-slate-600">{formatBand(t.area_low_m2, t.area_high_m2, t.area_m2)}</span>
            </td>
            <td className="py-1">{t.length_m > 0 ? formatLength(t.length_m, units) : ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function MeasurementsPanel({ data, units }: { data: Measurements | undefined; units: DisplayUnits }) {
  if (!data) return <p className="text-sm text-slate-600">Loading the measurements…</p>
  const bySide = data.sides

  return (
    <section aria-label="Measurements" className="space-y-4">
      <h3 className="text-sm font-semibold text-slate-900">What the photos add up to</h3>
      <p className="text-xs text-slate-600">
        Measured from photos, so the ± shows how far off a figure could be. Windows and doors are cut out of walls.
      </p>

      <div className="rounded border border-slate-300 bg-white p-3">
        <h4 className="mb-1 text-sm font-medium text-slate-900">Whole house</h4>
        <TotalsTable totals={data.totals} units={units} />
      </div>

      {bySide.map((side) => (
        <div key={side.id} className="rounded border border-slate-200 bg-white p-3">
          <h4 className="mb-1 text-sm font-medium text-slate-900">
            {SIDE_LABELS[side.name] ?? side.name}
            {side.copy_of && (
              <span className="ml-2 text-xs font-normal text-slate-600">
                same as {SIDE_LABELS[side.copy_of] ?? side.copy_of}
              </span>
            )}
          </h4>
          <TotalsTable totals={side.totals} units={units} />
          {side.warnings.length > 0 && (
            <ul className="mt-2 space-y-1">
              {[...new Set(side.warnings.map((w) => w.code))].map((code) => (
                <li key={code} className="text-sm text-amber-900">
                  {WARNINGS[code] ?? code}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}

      {data.warnings.some((w) => ['PLANE_HAS_NO_SIDE', 'REGION_NOT_ON_A_WALL'].includes(w.code)) && (
        <ul className="space-y-1">
          {[...new Set(data.warnings.map((w) => w.code))]
            .filter((c) => ['PLANE_HAS_NO_SIDE', 'REGION_NOT_ON_A_WALL'].includes(c))
            .map((code) => (
              <li key={code} className="text-sm text-amber-900">
                {WARNINGS[code]}
              </li>
            ))}
        </ul>
      )}
    </section>
  )
}
