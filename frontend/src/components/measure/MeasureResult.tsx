import type { Measurements, TotalsEntry } from '../../api/geometry'
import { LABELS, areaParts, formatBandPlain, labelInfo, type DisplayUnits } from '../../lib/geometry'
import { sideLabel } from '../../lib/sides'
import { Badge, Notice, Skeleton } from '../../ui'

const WARNINGS: Record<string, string> = {
  SIDE_HAS_NO_MEASUREMENT: 'No measured wall yet for this side, so it is not in the totals.',
  SIDE_EXCLUDED: 'Left out of the estimate on purpose.',
  PLANE_NOT_CALIBRATED: 'A wall has no size yet, so its outlines are not measured.',
  PLANE_HAS_NO_SIDE: 'A wall is not linked to a side of the house, so it is not in the totals.',
  COPY_SOURCE_MISSING: 'This side should copy another one, but no side to copy is chosen.',
  MANUAL_SIZE_MISSING: 'Type this side\u2019s width and height.',
  REGION_NOT_ON_A_WALL: 'An outline is not on any wall, so it is not measured.',
  WALL_SIZE_IMPLAUSIBLE: 'A wall is narrower than 1 m, wider than 40 m or taller than 25 m. Check the width and height you typed.',
  WALL_TOO_TALL_FOR_STOREYS: 'A wall is taller than the number of storeys allows. Check its height, or the storeys in the project details.',
  OPENINGS_TAKE_MOST_OF_THE_WALL: 'Windows and doors take most of a wall. Check that they are outlined correctly.',
  WINDOW_SIZE_IMPLAUSIBLE: 'A window looks unusually large. Check the size you gave for its wall.',
  DOOR_HEIGHT_ODD: 'A door is much lower or taller than usual (1.5 to 3.6 m). Check the size you gave for its wall.',
  REGION_TINY: 'An outline is tiny, maybe a stray click. Remove it if it is a mistake.',
}

/** Things that are on purpose, not mistakes: said calmly, not as a warning. */
const ON_PURPOSE = new Set(['SIDE_EXCLUDED'])

/** The most bullets one notice carries. */
const MAX_BULLETS = 3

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

/** One figure of the whole house: the area first, then the other unit and how far off it could be. */
function AreaRow({ label, entry, units }: { label: string; entry: TotalsEntry | undefined; units: DisplayUnits }) {
  if (!entry || entry.count === 0) {
    return (
      <div className="flex items-baseline justify-between gap-3">
        <dt className="text-body text-ink-soft">{label}</dt>
        <dd className="text-body text-ink-soft">None outlined</dd>
      </div>
    )
  }
  const [first, second] = areaParts(entry.area_m2, units)
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="pt-1 text-body text-ink-soft">
        {label} ({entry.count})
      </dt>
      <dd className="text-right">
        <span className="block text-title font-semibold text-ink tabular-nums">{first}</span>
        <span className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-small text-ink-soft">
          {second}
          <Badge>{formatBandPlain(entry.area_low_m2, entry.area_high_m2, entry.area_m2)}</Badge>
        </span>
      </dd>
    </div>
  )
}

interface Props {
  data: Measurements | undefined
  units: DisplayUnits
  /** There are changes that are not saved yet, so these figures are the last saved ones. */
  stale?: boolean
  /** Sides the "other sides" paragraph already talks about: their "no measured wall" is not repeated. */
  coveredSides?: string[]
}

/** What the photos add up to: three plain numbers, and at most one short notice. */
export function MeasureResult({ data, units, stale, coveredSides = [] }: Props) {
  if (!data) {
    return (
      <div aria-busy="true" aria-label="Loading the measurements" className="space-y-3">
        <Skeleton className="h-24 w-full" />
      </div>
    )
  }

  const all = findings(data).filter((f) => !(f.code === 'SIDE_HAS_NO_MEASUREMENT' && f.side && coveredSides.includes(f.side)))
  const toCheck = all.filter((f) => !ON_PURPOSE.has(f.code))
  const leftOut = data.sides.filter((s) => s.mode === 'excluded').map((s) => sideLabel(s.name))
  const shown = toCheck.slice(0, MAX_BULLETS)
  const hidden = toCheck.length - shown.length
  const totals = data.totals
  const main = new Set(['wall', 'window', 'door'])
  const others = Object.entries(totals)
    .filter(([label, t]) => !main.has(label) && t.count > 0)
    .sort((a, b) => order(a[0]) - order(b[0]))
  const measuredNothing = Object.keys(totals).length === 0

  return (
    <section aria-label="Measurements" className="space-y-3 rounded-card border border-line bg-surface p-4 sm:p-6">
      <h3 className="text-heading text-ink">What we measured</h3>

      {measuredNothing ? (
        <p className="text-body text-ink-soft">
          Nothing is measured yet. Type the size of the wall above, then press Save.
        </p>
      ) : (
        <>
          {stale && <p className="text-small text-warn">These figures are from your last save. Save to update them.</p>}
          <dl className="space-y-3">
            <AreaRow label="Walls" entry={totals.wall} units={units} />
            <AreaRow label="Windows" entry={totals.window} units={units} />
            <AreaRow label="Doors" entry={totals.door} units={units} />
          </dl>
          <p className="text-small text-ink-soft">Windows and doors are taken off the walls.</p>
          {others.length > 0 && (
            <p className="text-small text-ink-soft">
              Also counted:{' '}
              {others.map(([label, t]) => `${labelInfo(label).name} ${t.count}`).join(', ')}.
            </p>
          )}
        </>
      )}

      {leftOut.length > 0 && <p className="text-small text-ink-soft">Left out of the estimate on purpose: {leftOut.join(', ')}.</p>}

      {/* before anything is measured the warnings only say what the question above already asks */}
      {!measuredNothing && shown.length > 0 && (
        <Notice tone="warn" title={shown.length === 1 && hidden === 0 ? 'One thing to look at' : 'A few things to look at'}>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {shown.map((f) => (
              <li key={`${f.code}|${f.side ?? ''}`}>
                {f.side && <strong className="font-medium text-ink">{sideLabel(f.side)}: </strong>}
                {WARNINGS[f.code] ?? 'Something here needs a second look.'}
              </li>
            ))}
          </ul>
          {hidden > 0 && <p className="mt-1">And {hidden} more. Fix these first.</p>}
        </Notice>
      )}
    </section>
  )
}
