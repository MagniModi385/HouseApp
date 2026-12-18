import type { Estimate } from '../../api/estimates'
import { formatMoney, formatShare } from '../../lib/money'
import { Card, CardBody, CardHeader, KeyValueList } from '../../ui'
import type { CategoryGroup } from './estimateModel'

/** Where the money goes: one solid bar per kind of cost, the biggest first, with its amount and share. */
export function CategoryBars({ groups, currency }: { groups: CategoryGroup[]; currency: string }) {
  const total = groups.reduce((n, g) => n + g.amount, 0)
  return (
    <Card className="h-full">
      <CardHeader
        as="h3"
        title="Where the money goes"
        description="Each part's share of the cost before extras and GST."
      />
      <CardBody>
        <ul className="space-y-4">
          {groups.map((group) => (
            <li key={group.category}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2 text-body text-ink">
                  <span
                    aria-hidden="true"
                    className="size-3 shrink-0 rounded-[0.2rem]"
                    style={{ backgroundColor: group.colour }}
                  />
                  <span className="truncate">{group.name}</span>
                </span>
                <span className="shrink-0 text-body tabular-nums">
                  <span className="font-medium text-ink">{formatMoney(group.amount, currency)}</span>
                  <span className="ml-2 inline-block min-w-9 text-right text-small text-ink-soft">
                    {formatShare(group.amount, total)}
                  </span>
                </span>
              </div>
              <div aria-hidden="true" className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-line">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${Math.max(group.share, group.amount > 0 ? 1.5 : 0)}%`, backgroundColor: group.colour }}
                />
              </div>
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  )
}

/** How the total is built up from the four kinds of cost, then the extras and GST. */
export function TotalsCard({
  estimate,
  contingencyPct,
}: {
  estimate: Estimate
  contingencyPct: number
}) {
  const t = estimate.totals
  const c = estimate.currency
  const parts: [string, number][] = [
    ['Materials', t.material],
    ['Labour', t.labour],
    ['Preparation', t.preparation],
    ['Scaffolding', t.scaffolding],
  ]
  const items = [
    ...parts.filter(([, value]) => value > 0).map(([label, value]) => ({ label, value: formatMoney(value, c) })),
    {
      label: <span className="font-semibold text-ink">Subtotal</span>,
      value: <span className="font-semibold">{formatMoney(t.subtotal, c)}</span>,
    },
    { label: `Extra for surprises (${contingencyPct}%)`, value: formatMoney(t.contingency, c) },
    { label: 'GST', value: formatMoney(t.tax, c) },
    {
      label: <span className="text-heading font-semibold text-ink">Total</span>,
      value: <span className="text-heading font-semibold">{formatMoney(t.grand_total, c)}</span>,
    },
  ]
  return (
    <Card className="h-full">
      <CardHeader as="h3" title="How the total adds up" />
      <CardBody className="pt-2 sm:pt-3">
        <KeyValueList items={items} />
      </CardBody>
    </Card>
  )
}
