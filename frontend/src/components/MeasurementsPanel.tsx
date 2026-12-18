import type { ReactNode } from 'react'

import type { Measurements, TotalsEntry } from '../api/geometry'
import {
  LABELS,
  areaParts,
  formatArea,
  formatBand,
  formatLength,
  labelInfo,
  type DisplayUnits,
} from '../lib/geometry'
import { sideLabel } from '../lib/sides'
import { Badge, Card, CardBody, CardHeader, Notice, Skeleton, Stat, Table, type TableColumn } from '../ui'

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

/** Things that are on purpose, not mistakes: shown calmly instead of as a warning. */
const ON_PURPOSE = new Set(['SIDE_EXCLUDED'])

const order = (label: string) => LABELS.findIndex((l) => l.id === label)

interface Finding {
  code: string
  /** The side it is about, when it is about one. */
  side: string | null
}

/** Every warning the server sent, once each. Side-specific ones keep their side. */
function findings(data: Measurements): Finding[] {
  const seen = new Set<string>()
  const out: Finding[] = []
  const add = (code: string, side: string | null) => {
    const key = `${code}|${side ?? ''}`
    if (seen.has(key)) return
    seen.add(key)
    out.push({ code, side })
  }
  for (const side of data.sides) for (const w of side.warnings) add(w.code, side.name)
  // the totals repeat the side warnings: only add what no side already said
  const bySide = new Set(out.map((f) => f.code))
  for (const w of data.warnings) {
    if (w.side) add(w.code, w.side)
    else if (!bySide.has(w.code)) add(w.code, null)
  }
  return out
}

function FindingList({ items }: { items: Finding[] }) {
  return (
    <ul className="mt-1 list-disc space-y-1 pl-5">
      {items.map((f) => (
        <li key={`${f.code}|${f.side ?? ''}`}>
          {f.side && <strong className="font-medium text-ink">{sideLabel(f.side)}: </strong>}
          {WARNINGS[f.code] ?? 'Something here needs a second look.'}
        </li>
      ))}
    </ul>
  )
}

interface Row {
  label: string
  totals: TotalsEntry
}

function partsTable(rows: Row[], units: DisplayUnits, caption: string): ReactNode {
  const columns: TableColumn<Row>[] = [
    { key: 'part', header: 'Part', rowHeader: true, cell: (r) => labelInfo(r.label).name },
    { key: 'count', header: 'How many', align: 'right', cell: (r) => r.totals.count },
    {
      key: 'area',
      header: 'Area',
      align: 'right',
      cell: (r) => (
        <>
          {formatArea(r.totals.area_m2, units)}{' '}
          <span className="text-small text-ink-soft">
            {formatBand(r.totals.area_low_m2, r.totals.area_high_m2, r.totals.area_m2)}
          </span>
        </>
      ),
    },
  ]
  // lengths only matter for railings and roof edges: no empty column when there are none
  if (rows.some((r) => r.totals.length_m > 0)) {
    columns.push({
      key: 'length',
      header: 'Length',
      align: 'right',
      cell: (r) => (r.totals.length_m > 0 ? formatLength(r.totals.length_m, units) : ''),
    })
  }
  return <Table caption={caption} columns={columns} rows={rows} rowKey={(r) => r.label} />
}

const toRows = (totals: Record<string, TotalsEntry>): Row[] =>
  Object.entries(totals)
    .sort((a, b) => order(a[0]) - order(b[0]))
    .map(([label, t]) => ({ label, totals: t }))

/** One figure of the whole house: the area first, the other unit and the ± under it. */
function AreaStat({ label, entry, units }: { label: string; entry: TotalsEntry | undefined; units: DisplayUnits }) {
  if (!entry || entry.count === 0) {
    return <Stat label={label} value="None" hint="Not outlined yet" />
  }
  const [first, second] = areaParts(entry.area_m2, units)
  return (
    <Stat
      label={`${label} (${entry.count})`}
      value={first}
      hint={
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {second}
          <Badge>{formatBand(entry.area_low_m2, entry.area_high_m2, entry.area_m2)}</Badge>
        </span>
      }
    />
  )
}

/** What the photos add up to: the numbers, and what to check before relying on them. */
export function MeasurementsPanel({
  data,
  units,
  stale,
}: {
  data: Measurements | undefined
  units: DisplayUnits
  /** There are changes that are not saved yet, so these figures are the last saved ones. */
  stale?: boolean
}) {
  if (!data) {
    return (
      <div aria-busy="true" aria-label="Loading the measurements" className="space-y-3">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }

  const all = findings(data)
  const toCheck = all.filter((f) => !ON_PURPOSE.has(f.code))
  const onPurpose = all.filter((f) => ON_PURPOSE.has(f.code))
  const totals = data.totals
  const main = new Set(['wall', 'window', 'door', 'gate'])
  const others = toRows(Object.fromEntries(Object.entries(totals).filter(([label]) => !main.has(label))))
  const otherCount = others.reduce((sum, r) => sum + r.totals.count, 0)
  const measuredNothing = Object.keys(totals).length === 0

  return (
    <section aria-label="Measurements" className="space-y-4">
      {stale && (
        <Notice tone="info">These figures are from your last save. Save to update them.</Notice>
      )}

      {toCheck.length > 0 && (
        <Notice tone="warn" title={toCheck.length === 1 ? 'One thing to check' : `${toCheck.length} things to check`}>
          <FindingList items={toCheck} />
        </Notice>
      )}
      {onPurpose.length > 0 && (
        <Notice tone="info" title="Left out on purpose">
          <FindingList items={onPurpose} />
        </Notice>
      )}

      <Card as="section" aria-label="Whole house">
        <CardHeader
          as="h3"
          title="Whole house"
          description="Measured from photos, so the ± shows how far off a figure could be. Windows and doors are cut out of walls."
        />
        <CardBody className="sm:pt-4">
          {measuredNothing ? (
            <p className="text-body text-ink-soft">
              Nothing is measured yet. Outline a wall, then give its size on the Scale tab.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-x-4 gap-y-5">
              <AreaStat label="Walls" entry={totals.wall} units={units} />
              <AreaStat label="Windows" entry={totals.window} units={units} />
              <AreaStat label="Doors" entry={totals.door} units={units} />
              {totals.gate && <AreaStat label="Gates" entry={totals.gate} units={units} />}
              {otherCount > 0 && (
                <Stat
                  label="Other parts"
                  value={otherCount}
                  hint={otherCount === 1 ? 'outline, listed below' : 'outlines, listed below'}
                />
              )}
            </div>
          )}
        </CardBody>
        {others.length > 0 && (
          <div className="border-t border-line px-2 pb-2 sm:px-4">{partsTable(others, units, 'Other parts of the house')}</div>
        )}
      </Card>

      <ul aria-label="Side by side" className="space-y-3">
        {data.sides.map((side) => {
          const rows = toRows(side.totals)
          const warned = side.warnings.some((w) => !ON_PURPOSE.has(w.code))
          return (
            <Card as="li" key={side.id}>
              <CardHeader
                as="h4"
                title={sideLabel(side.name)}
                description={side.copy_of ? `Same as ${sideLabel(side.copy_of)}` : undefined}
                action={
                  side.mode === 'excluded' ? (
                    <Badge>Left out</Badge>
                  ) : warned ? (
                    <Badge tone="warn">Needs a look</Badge>
                  ) : undefined
                }
              />
              <div className="px-2 pt-2 pb-3 sm:px-4">
                {rows.length > 0 ? (
                  partsTable(rows, units, `Parts on the ${sideLabel(side.name).toLowerCase()}`)
                ) : (
                  <p className="px-2 py-1 text-body text-ink-soft">Nothing measured on this side.</p>
                )}
              </div>
            </Card>
          )
        })}
      </ul>
    </section>
  )
}
