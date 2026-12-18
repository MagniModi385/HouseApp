import { RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'

import type { RateRow } from '../../api/estimates'
import { fromMinor, toMinor } from '../../lib/money'
import { Badge, Button, Card, CardHeader, Input } from '../../ui'

// The columns of the table, shared by the heading row and every material row. Under 48 rem of room
// a material becomes a small form with its fields one under the other.
const GRID = '@3xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.8fr)_6rem]'

const unitName = (unit: string) => (unit === 'm2' ? 'm²' : unit)

function Cell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <span aria-hidden="true" className="mb-1 block text-small text-ink-soft @3xl:hidden">
        {title}
      </span>
      {children}
    </div>
  )
}

function RateEditor({ row, onSave }: { row: RateRow; onSave: (c: Partial<RateRow>) => void }) {
  const [rate, setRate] = useState(fromMinor(row.rate_per_unit_minor))
  const [labour, setLabour] = useState(fromMinor(row.labour_rate_minor))
  const [waste, setWaste] = useState(row.wastage_pct == null ? '' : String(row.wastage_pct))

  const latest = useRef({ row, onSave })
  useEffect(() => {
    latest.current = { row, onSave }
  })

  // wait until typing pauses, then save
  useEffect(() => {
    const { row } = latest.current
    const next = {
      rate_per_unit_minor: toMinor(rate),
      labour_rate_minor: toMinor(labour),
      wastage_pct: waste.trim() === '' || Number.isNaN(Number(waste)) ? null : Number(waste),
    }
    const same =
      next.rate_per_unit_minor === row.rate_per_unit_minor &&
      next.labour_rate_minor === row.labour_rate_minor &&
      next.wastage_pct === row.wastage_pct
    if (same) return
    const timer = window.setTimeout(() => latest.current.onSave(next), 700)
    return () => window.clearTimeout(timer)
  }, [rate, labour, waste])

  const own = row.rate_per_unit_minor != null || row.labour_rate_minor != null || row.wastage_pct != null
  const unit = unitName(row.unit)
  const labourUnit = unitName(row.labour_unit)

  return (
    <li className={`grid grid-cols-2 gap-3 border-t border-line px-4 py-4 first:border-t-0 sm:px-6 @3xl:items-center @3xl:gap-4 @3xl:py-3 ${GRID}`}>
      <div className="col-span-2 min-w-0 @3xl:col-span-1">
        <p className="text-body font-medium text-ink">{row.name}</p>
        <div className="mt-1 flex flex-wrap gap-1.5 empty:hidden">
          {row.is_sample && !own && <Badge tone="warn">sample values</Badge>}
          {own && <Badge tone="brand">your rates</Badge>}
        </div>
      </div>
      <Cell title="Price">
        <Input
          aria-label={`Price per ${unit} for ${row.name}`}
          inputMode="decimal"
          prefix="₹"
          suffix={`per ${unit}`}
          value={rate}
          placeholder={fromMinor(row.catalogue_rate_minor)}
          onChange={(e) => setRate(e.target.value)}
        />
      </Cell>
      <Cell title="Labour">
        <Input
          aria-label={`Labour per ${labourUnit} for ${row.name}`}
          inputMode="decimal"
          prefix="₹"
          suffix={`per ${labourUnit}`}
          value={labour}
          placeholder={fromMinor(row.catalogue_labour_minor)}
          onChange={(e) => setLabour(e.target.value)}
        />
      </Cell>
      <Cell title="Waste">
        <Input
          aria-label={`Waste for ${row.name}`}
          inputMode="decimal"
          suffix="% waste"
          value={waste}
          placeholder={String(row.catalogue_wastage_pct)}
          onChange={(e) => setWaste(e.target.value)}
        />
      </Cell>
      <div className="flex items-end justify-end @3xl:block @3xl:text-right">
        {own && (
          <Button
            size="sm"
            icon={<RotateCcw />}
            aria-label={`Use the catalogue rates for ${row.name}`}
            onClick={() => {
              setRate('')
              setLabour('')
              setWaste('')
            }}
          >
            Reset
          </Button>
        )}
      </div>
    </li>
  )
}

interface RatesCardProps {
  rows: RateRow[]
  onSave: (row: RateRow, changes: Partial<RateRow>) => void
  /** Something to say above the rows, for example that saving failed. */
  notice?: ReactNode
}

/** The price, labour and waste of each material in the design, with the catalogue figure as the grey hint. */
export function RatesCard({ rows, onSave, notice }: RatesCardProps) {
  return (
    <Card as="section" aria-label="Rates" id="estimate-rates" className="overflow-hidden">
      <CardHeader
        as="h3"
        title="Rates you can change"
        description="The grey figure is the catalogue's. Type your own price to use it for this project only; the estimate updates when you stop typing."
      />
      {notice && <div className="px-4 pt-4 sm:px-6">{notice}</div>}
      <div className="mt-4 border-t border-line">
        <div
          aria-hidden="true"
          className={`hidden gap-4 border-b border-line bg-canvas px-6 py-2 text-label text-ink-soft @3xl:grid ${GRID}`}
        >
          <span>Material</span>
          <span>Price</span>
          <span>Labour</span>
          <span>Waste</span>
          <span />
        </div>
        <ul>
          {rows.map((row) => (
            <RateEditor
              key={`${row.material_id}-${row.rate_per_unit_minor}-${row.labour_rate_minor}-${row.wastage_pct}`}
              row={row}
              onSave={(changes) => onSave(row, changes)}
            />
          ))}
        </ul>
      </div>
    </Card>
  )
}
