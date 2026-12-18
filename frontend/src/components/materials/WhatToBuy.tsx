import { ShoppingCart } from 'lucide-react'

import type { PurchaseRow, Quantities } from '../../api/materials'
import { labelInfo } from '../../lib/geometry'
import { formatQty, SIDE_NAMES, totalPacks, warningText } from '../../lib/materials'
import { Card, CardBody, CardHeader, Notice, Skeleton, Swatch, Table, type TableColumn } from '../../ui'

interface WhatToBuyProps {
  data: Quantities | undefined
  loading: boolean
}

const COLUMNS: TableColumn<PurchaseRow>[] = [
  {
    key: 'material',
    header: 'Material',
    rowHeader: true,
    cell: (row) => (
      <span className="inline-flex items-start gap-2">
        <Swatch hex={row.colour_hex ?? row.material.swatch_hex ?? '#e2e8f0'} size="sm" className="mt-1" />
        <span>
          <span>{row.material.name}</span>
          {row.colour_name && <span className="ml-2 text-small font-normal text-ink-soft">{row.colour_name}</span>}
        </span>
      </span>
    ),
  },
  { key: 'need', header: 'You need', cell: (row) => formatQty(row.required.qty, row.required.unit) },
  { key: 'buy', header: 'Buy', cell: (row) => <span className="font-semibold text-ink">{row.purchase_text}</span> },
]

/** The shopping list: what to buy for the design in use, and how it was worked out. */
export function WhatToBuy({ data, loading }: WhatToBuyProps) {
  if (loading) {
    return (
      <Card>
        <CardBody className="space-y-3">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-16 w-full" />
        </CardBody>
      </Card>
    )
  }
  if (!data || data.purchase_list.length === 0) {
    return (
      <Card className="border-dashed">
        <CardBody className="flex items-start gap-3 text-body text-ink-soft">
          <ShoppingCart aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ink-faint" />
          <p>The list of what to buy appears here once a part has a material.</p>
        </CardBody>
      </Card>
    )
  }

  const mains = data.lines.filter((l) => l.kind !== 'prep_labour')
  const { packs, counted } = totalPacks(data.purchase_list)

  return (
    <Card as="section" aria-label="What to buy">
      <CardHeader
        as="h3"
        title="What to buy"
        description="Includes the usual waste. Packs are rounded up once for the whole house, in the cheapest mix of sizes."
      />
      <CardBody className="space-y-4">
        {counted > 0 && (
          <div className="flex items-baseline gap-2 rounded-control bg-brand-tint px-4 py-3">
            <span className="text-display font-semibold text-brand-strong tabular-nums">{packs}</span>
            <span className="text-body font-medium text-ink">
              {packs === 1 ? 'pack, box or sheet' : 'packs, boxes or sheets'} to buy in all
            </span>
          </div>
        )}

        <Table
          caption="What to buy"
          columns={COLUMNS}
          rows={data.purchase_list}
          rowKey={(row) => `${row.material.slug}-${row.colour_hex ?? ''}-${row.tile_size ?? ''}`}
        />

        {data.warnings.length > 0 && (
          <Notice tone="warn" title="Check before you buy">
            <ul className="space-y-1">
              {data.warnings.map((w, i) => (
                <li key={`${w.code}-${i}`}>{warningText(w)}</li>
              ))}
            </ul>
          </Notice>
        )}

        <details className="rounded-control border border-line bg-canvas p-3">
          <summary className="cursor-pointer text-body font-medium text-ink">How this was worked out</summary>
          <ul className="mt-2 space-y-2 text-small text-ink-soft">
            {mains.map((l) => (
              <li key={l.id}>
                <span className="font-medium text-ink">
                  {l.side ? `${SIDE_NAMES[l.side] ?? l.side}: ` : ''}
                  {labelInfo(l.label).name}
                  {l.material ? `, ${l.material.name}` : ''}
                  {l.copied_from ? ` (same as ${SIDE_NAMES[l.copied_from] ?? l.copied_from})` : ''}
                </span>
                <br />
                {l.working}
                {l.note && <span className="text-ink-faint"> ({l.note})</span>}
              </li>
            ))}
          </ul>
        </details>
      </CardBody>
    </Card>
  )
}
