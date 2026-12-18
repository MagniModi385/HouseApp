import { ChevronRight } from 'lucide-react'

import type { CostLine } from '../../api/estimates'
import { formatMoney } from '../../lib/money'
import { Badge, Card, CardHeader } from '../../ui'
import { formatWhen } from '../format'
import { KIND_LABEL, type CategoryGroup } from './estimateModel'

/** Where the price of a material came from. Only materials carry a price of their own. */
function RateSourceBadge({ line }: { line: CostLine }) {
  if (line.kind !== 'material') return null
  if (line.rate_source === 'project') return <Badge tone="brand">Your own rate</Badge>
  if (line.is_sample) return <Badge tone="warn">Sample value</Badge>
  return <Badge>Catalogue rate</Badge>
}

function LineRow({ line, currency }: { line: CostLine; currency: string }) {
  return (
    <li className="border-t border-line first:border-t-0">
      <details className="group">
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-canvas sm:px-6 [&::-webkit-details-marker]:hidden">
          <ChevronRight
            aria-hidden="true"
            className="size-4 shrink-0 text-ink-soft transition-transform group-open:rotate-90"
          />
          <span className="min-w-0 flex-1">
            <span className="block text-body font-medium text-ink">{line.description}</span>
            <span className="block text-small text-ink-soft">
              {KIND_LABEL[line.kind]}
              {line.buy && ` · Buy ${line.buy}`}
            </span>
          </span>
          <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
            <RateSourceBadge line={line} />
            <span className="text-body font-medium text-ink tabular-nums">
              {formatMoney(line.amount_minor, currency)}
            </span>
          </span>
        </summary>
        <div className="space-y-1 pr-4 pb-4 pl-11 text-small text-ink-soft sm:pr-6 sm:pl-[3.25rem]">
          <p className="text-ink">{line.formula}</p>
          <p>
            Range {formatMoney(line.low_minor, currency)} to {formatMoney(line.high_minor, currency)}
          </p>
          {line.rates_updated_at && <p>Rate checked {formatWhen(line.rates_updated_at)}</p>}
        </div>
      </details>
    </li>
  )
}

/** One card for each kind of cost, with its lines. A line opens to show how it was worked out. */
export function LinesCard({ group, currency }: { group: CategoryGroup; currency: string }) {
  return (
    <Card as="section" aria-label={group.name} className="overflow-hidden">
      <CardHeader
        as="h4"
        className="pb-3"
        title={
          <span className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-3 shrink-0 rounded-[0.2rem]"
              style={{ backgroundColor: group.colour }}
            />
            {group.name}
          </span>
        }
        action={
          <span className="text-heading font-semibold text-ink tabular-nums">
            {formatMoney(group.amount, currency)}
          </span>
        }
      />
      <ul className="border-t border-line">
        {group.lines.map((line, index) => (
          <LineRow key={`${line.kind}-${line.description}-${index}`} line={line} currency={currency} />
        ))}
      </ul>
    </Card>
  )
}
