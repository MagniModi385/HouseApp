import { TrendingDown } from 'lucide-react'

import type { Comparison } from '../../api/estimates'
import { formatMoney } from '../../lib/money'
import { Badge, Card, CardHeader, Table, type TableColumn } from '../../ui'
import { cheapestIndex, costCategoryName } from './estimateModel'

interface CompareCardProps {
  comparison: Comparison
  currency: string
}

/** Every design's cost part by part. The design with the lowest total is marked. */
export function CompareCard({ comparison, currency }: CompareCardProps) {
  const { variants, categories } = comparison
  const cheapest = cheapestIndex(variants.map((v) => v.totals.grand_total))

  const columns: TableColumn<string>[] = [
    { key: 'part', header: 'Part of the cost', rowHeader: true, cell: (c) => costCategoryName(c) },
    ...variants.map((variant) => ({
      key: variant.variant_id,
      header: variant.name,
      align: 'right' as const,
      cell: (category: string) => {
        const amount = variant.totals.by_category[category] ?? 0
        return amount > 0 ? formatMoney(amount, currency) : '—'
      },
    })),
  ]

  const footer = [
    'Total with extras and GST',
    ...variants.map((variant, index) => (
      <span key={variant.variant_id} className="inline-flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
        {index === cheapest && (
          <Badge tone="ok" icon={<TrendingDown aria-hidden="true" />}>
            Lowest
          </Badge>
        )}
        <span className={index === cheapest ? 'text-ok' : undefined}>
          {formatMoney(variant.totals.grand_total, currency)}
        </span>
      </span>
    )),
  ]

  return (
    <Card as="section" aria-label="Compare designs" className="overflow-hidden">
      <CardHeader
        as="h3"
        title="Compare designs"
        description="What each design costs, part by part. The lowest total is marked."
      />
      <div className="mt-3 overflow-x-auto px-4 pb-3 sm:px-3">
        <Table caption="Cost of each design" columns={columns} rows={categories} rowKey={(c) => c} footer={footer} />
      </div>
    </Card>
  )
}
