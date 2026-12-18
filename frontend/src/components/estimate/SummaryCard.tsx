import type { Estimate } from '../../api/estimates'
import type { DisplayUnits } from '../../api/projects'
import { M2_TO_SQFT } from '../../lib/geometry'
import { formatMoney, formatMoneyWhole } from '../../lib/money'
import { Card, cn, Stat } from '../../ui'
import { costPerArea, finishedAreaM2 } from './estimateModel'

const grouped = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 0 })

/** The four numbers at the top: the most likely total, the low and high ends, and the cost for each square foot. */
export function SummaryCard({ estimate, displayUnits }: { estimate: Estimate; displayUnits: DisplayUnits }) {
  const { totals, currency } = estimate
  const area = costPerArea(totals.grand_total, finishedAreaM2(estimate.lines))
  const imperial = displayUnits === 'imperial'

  const perArea = area
    ? {
        label: imperial ? 'Cost per sq ft' : 'Cost per m²',
        value: formatMoneyWhole(imperial ? area.sqft : area.m2, currency),
        hint: imperial
          ? `${formatMoneyWhole(area.m2, currency)} per m², over ${grouped(area.areaSqft)} sq ft`
          : `${formatMoneyWhole(area.sqft, currency)} per sq ft, over ${grouped(area.areaSqft / M2_TO_SQFT)} m²`,
      }
    : { label: imperial ? 'Cost per sq ft' : 'Cost per m²', value: '—', hint: 'Shown once a part is measured' }

  const cell = 'min-w-0 @2xl:border-l @2xl:border-line @2xl:pl-6'

  return (
    <Card>
      <div className="grid grid-cols-2 gap-x-4 gap-y-5 p-4 sm:p-6 @2xl:grid-cols-[1.4fr_1fr_1fr_1fr] @2xl:gap-x-6">
        <div className="col-span-2 min-w-0 @2xl:col-span-1">
          <p className="text-label text-ink-soft">Most likely total</p>
          <p className="text-3xl font-semibold tracking-tight text-ink tabular-nums">
            {formatMoney(totals.grand_total, currency)}
          </p>
          <p className="mt-0.5 text-small text-ink-soft">With extras and GST included</p>
        </div>
        <Stat
          className={cell}
          label="Low"
          value={formatMoney(totals.low, currency)}
          hint="If the real areas are a little smaller"
        />
        <Stat
          className={cell}
          label="High"
          value={formatMoney(totals.high, currency)}
          hint="If the real areas are a little bigger"
        />
        <Stat
          className={cn(cell, 'col-span-2 @2xl:col-span-1')}
          label={perArea.label}
          value={perArea.value}
          hint={perArea.hint}
        />
      </div>
    </Card>
  )
}
