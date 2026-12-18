import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'

import {
  compareDesigns,
  getEstimate,
  getRates,
  makeEstimate,
  putRates,
  type CostLine,
  type Estimate,
  type RateRow,
} from '../api/estimates'
import { listVariants } from '../api/materials'
import type { Project } from '../api/projects'
import { errorCode } from '../lib/apiError'
import { formatMoney, fromMinor, toMinor } from '../lib/money'
import { categoryName } from '../lib/materials'
import { showErrorToast } from '../lib/toastError'
import { inputClass, primaryButtonClass, secondaryButtonClass } from './FormField'

const SIDE_NAMES: Record<string, string> = { front: 'front', left: 'left side', right: 'right side', rear: 'back' }

type AssumptionText = (side?: string, material?: string, what?: string) => string

const ASSUMPTIONS: Record<string, AssumptionText> = {
  SAMPLE_RATES: () => 'Some rates are sample values, not real prices. Replace them with your own below.',
  SIDE_EXCLUDED: (side) => `The ${SIDE_NAMES[side ?? ''] ?? side} of the house is left out.`,
  SIDE_TYPED_IN: (side) => `The ${SIDE_NAMES[side ?? ''] ?? side} uses the size you typed in.`,
  DEFAULT_DOOR_SIZE: () => 'A standard door size was used to set the scale on at least one wall (about ±10%).',
  SINGLE_LENGTH_SCALE: () => 'One length was used to set the scale on at least one wall (about ±15%).',
  PLASTERING_EXCLUDED: () => 'Bare brick needs plastering first. Plastering is not in this estimate.',
  NO_SCAFFOLDING: () => 'Scaffolding is not included. Add it in the project details if you need it.',
  SCAFFOLDING_ABOVE_GROUND: () => 'Scaffolding is priced for the part of the finished area above the ground floor.',
  COST_PER_AREA_UNUSUAL: () => 'The cost per square metre looks unusual. Check the rates and the quantities.',
  RATE_FAR_FROM_CATALOGUE: (_side, material, what) => `The ${what} rate you entered for ${material} is far from the catalogue figure. Check it.`,
  CHECK_MEASUREMENTS: () => 'Some measurements look wrong (see the warnings in step 4). The estimate follows them.',
  REGION_NOT_MEASURED: () => 'A part has no scale yet, so it is left out.',
  REGION_NOT_ON_A_WALL: () => 'A part is not on any wall, so it is left out.',
  SIDE_NOT_MANUAL: () => 'A side has a material but no typed-in size, so it is left out.',
}

const KIND_ORDER = ['material', 'labour', 'preparation', 'scaffolding']

function LineRow({ line, currency }: { line: CostLine; currency: string }) {
  return (
    <li className="border-t border-slate-200 py-2">
      <details>
        <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-2 text-sm">
          <span className="text-slate-900">
            {line.description}
            {line.buy && <span className="ml-2 text-xs text-slate-600">{line.buy}</span>}
          </span>
          <span className="font-medium text-slate-900">{formatMoney(line.amount_minor, currency)}</span>
        </summary>
        <div className="mt-1 space-y-0.5 text-xs text-slate-700">
          <p>{line.formula}</p>
          <p>
            Range {formatMoney(line.low_minor, currency)} to {formatMoney(line.high_minor, currency)}
            {line.kind === 'material' &&
              (line.rate_source === 'project'
                ? '. Rate: your own.'
                : line.is_sample
                  ? '. Rate: sample value.'
                  : '. Rate: catalogue.')}
          </p>
        </div>
      </details>
    </li>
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
  return (
    <tr className="border-t border-slate-200 align-top">
      <td className="p-2 text-sm">
        {row.name}
        {row.is_sample && !own && <span className="ml-2 text-xs text-slate-600">sample values</span>}
        {own && <span className="ml-2 text-xs text-blue-800">your rates</span>}
      </td>
      <td className="p-2">
        <label className="sr-only" htmlFor={`rate-${row.slug}`}>{`Price per ${row.unit} for ${row.name}`}</label>
        <input id={`rate-${row.slug}`} inputMode="decimal" className={`${inputClass} w-28 py-1`} value={rate}
          placeholder={fromMinor(row.catalogue_rate_minor)} onChange={(e) => setRate(e.target.value)} />
        <span className="ml-1 text-xs text-slate-600">per {row.unit}</span>
      </td>
      <td className="p-2">
        <label className="sr-only" htmlFor={`labour-${row.slug}`}>{`Labour per ${row.labour_unit === 'm2' ? 'm²' : row.labour_unit} for ${row.name}`}</label>
        <input id={`labour-${row.slug}`} inputMode="decimal" className={`${inputClass} w-24 py-1`} value={labour}
          placeholder={fromMinor(row.catalogue_labour_minor)} onChange={(e) => setLabour(e.target.value)} />
        <span className="ml-1 text-xs text-slate-600">per {row.labour_unit === 'm2' ? 'm²' : row.labour_unit}</span>
      </td>
      <td className="p-2">
        <label className="sr-only" htmlFor={`waste-${row.slug}`}>{`Waste for ${row.name}`}</label>
        <input id={`waste-${row.slug}`} inputMode="decimal" className={`${inputClass} w-20 py-1`} value={waste}
          placeholder={String(row.catalogue_wastage_pct)} onChange={(e) => setWaste(e.target.value)} />
        <span className="ml-1 text-xs text-slate-600">% waste</span>
      </td>
      <td className="p-2">
        {own && (
          <button type="button" className={secondaryButtonClass} aria-label={`Use the catalogue rates for ${row.name}`}
            onClick={() => { setRate(''); setLabour(''); setWaste('') }}>
            Reset
          </button>
        )}
      </td>
    </tr>
  )
}

function Totals({ estimate }: { estimate: Estimate }) {
  const t = estimate.totals
  const c = estimate.currency
  const rows: [string, number][] = [
    ['Materials', t.material],
    ['Labour', t.labour],
    ['Preparation', t.preparation],
    ['Scaffolding', t.scaffolding],
  ]
  return (
    <div className="space-y-3 rounded border border-slate-300 bg-white p-4">
      <div>
        <p className="text-sm text-slate-600">Most likely total</p>
        <p className="text-3xl font-semibold text-slate-900">{formatMoney(t.grand_total, c)}</p>
        <p className="text-sm text-slate-700">
          Could be {formatMoney(t.low, c)} to {formatMoney(t.high, c)}, depending on how exact the measurements are.
        </p>
      </div>
      <table className="w-full text-sm">
        <tbody>
          {rows.filter(([, v]) => v > 0).map(([label, v]) => (
            <tr key={label} className="border-t border-slate-200">
              <td className="py-1">{label}</td>
              <td className="py-1 text-right">{formatMoney(v, c)}</td>
            </tr>
          ))}
          <tr className="border-t border-slate-300 font-medium">
            <td className="py-1">Subtotal</td>
            <td className="py-1 text-right">{formatMoney(t.subtotal, c)}</td>
          </tr>
          <tr className="border-t border-slate-200">
            <td className="py-1">Extra for surprises</td>
            <td className="py-1 text-right">{formatMoney(t.contingency, c)}</td>
          </tr>
          <tr className="border-t border-slate-200">
            <td className="py-1">GST</td>
            <td className="py-1 text-right">{formatMoney(t.tax, c)}</td>
          </tr>
          <tr className="border-t border-slate-300 font-semibold">
            <td className="py-1">Total</td>
            <td className="py-1 text-right">{formatMoney(t.grand_total, c)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}

export function EstimateStep({ project }: { project: Project }) {
  const queryClient = useQueryClient()
  const variants = useQuery({ queryKey: ['variants', project.id], queryFn: () => listVariants(project.id) })
  const [picked, setPicked] = useState<string | null>(null)
  const variantId = picked && variants.data?.some((v) => v.id === picked) ? picked : (variants.data?.[0]?.id ?? null)

  const estimate = useQuery({
    queryKey: ['estimate', variantId, project.version],
    queryFn: () => getEstimate(variantId as string),
    enabled: variantId != null,
  })
  const rates = useQuery({
    queryKey: ['rates', project.id, project.version],
    queryFn: () => getRates(project.id),
    enabled: variantId != null,
  })
  const designs = variants.data ?? []
  const compare = useQuery({
    queryKey: ['compare', project.id, designs.map((v) => v.id).join(','), project.version, estimate.data?.id],
    queryFn: () => compareDesigns(project.id, designs.map((v) => v.id)),
    enabled: designs.length > 1 && estimate.data != null,
  })

  const make = useMutation({
    mutationFn: () => makeEstimate(variantId as string),
    onSuccess: (data) => {
      queryClient.setQueryData(['estimate', variantId, project.version], data)
      void queryClient.invalidateQueries({ queryKey: ['compare', project.id] })
    },
    onError: (e) => showErrorToast(errorCode(e)),
  })

  const saveRate = useMutation({
    mutationFn: (args: { row: RateRow; changes: Partial<RateRow> }) =>
      putRates(project.id, [
        {
          material_id: args.row.material_id,
          rate_per_unit_minor: args.changes.rate_per_unit_minor ?? null,
          labour_rate_minor: args.changes.labour_rate_minor ?? null,
          wastage_pct: args.changes.wastage_pct ?? null,
        },
      ]),
    onSuccess: (data) => {
      queryClient.setQueryData(['rates', project.id, project.version], data)
      if (estimate.data) make.mutate() // the totals follow the new rate
    },
    onError: (e) => showErrorToast(errorCode(e)),
  })

  if (variants.isPending) return <p className="text-slate-600">Loading…</p>
  if (variants.isError) return <p className="text-red-800">The designs could not be loaded. Try again in a moment.</p>
  if (!variantId) return <p className="text-sm text-slate-700">Make a design and choose materials in step 5 first.</p>

  const data = estimate.data
  const categories = data ? [...new Set(data.lines.map((l) => l.category))] : []

  return (
    <section aria-label="Estimate" className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Estimate</h2>
        <p role="note" className="mt-1 rounded border border-amber-700 bg-amber-50 p-2 text-sm font-medium text-amber-950">
          Advisory estimate, not a quotation. A contractor must measure and quote before any work.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-4">
        <div>
          <label htmlFor="estimate-design" className="mb-1 block text-sm font-medium text-slate-800">Design</label>
          <select id="estimate-design" className={`${inputClass} w-56`} value={variantId} onChange={(e) => setPicked(e.target.value)}>
            {designs.map((v) => (
              <option key={v.id} value={v.id}>{v.name}</option>
            ))}
          </select>
        </div>
        <button type="button" className={primaryButtonClass} disabled={make.isPending || (data != null && !data.stale)} onClick={() => make.mutate()}>
          {data ? 'Update estimate' : 'Work out the estimate'}
        </button>
        {data?.stale && (
          <span className="rounded border border-amber-700 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900">Out of date</span>
        )}
      </div>

      {estimate.isPending ? (
        <p className="text-slate-600">Loading…</p>
      ) : !data ? (
        <p className="text-sm text-slate-700">No estimate yet. Choose “Work out the estimate”.</p>
      ) : (
        <>
          <Totals estimate={data} />

          <div className="space-y-4">
            {categories.map((category) => {
              const lines = data.lines
                .filter((l) => l.category === category)
                .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind))
              const sum = lines.reduce((n, l) => n + l.amount_minor, 0)
              return (
                <section key={category} aria-label={category === 'preparation' ? 'Preparation' : category === 'scaffolding' ? 'Scaffolding' : categoryName(category)} className="rounded border border-slate-300 bg-white p-3">
                  <h3 className="flex justify-between text-sm font-semibold text-slate-900">
                    <span>{category === 'preparation' ? 'Preparation' : category === 'scaffolding' ? 'Scaffolding' : categoryName(category)}</span>
                    <span>{formatMoney(sum, data.currency)}</span>
                  </h3>
                  <ul>
                    {lines.map((l, i) => (
                      <LineRow key={`${l.kind}-${l.description}-${i}`} line={l} currency={data.currency} />
                    ))}
                  </ul>
                </section>
              )
            })}
          </div>

          {data.assumptions.length > 0 && (
            <section aria-label="What this estimate assumes">
              <h3 className="mb-1 text-base font-semibold text-slate-900">What this estimate assumes</h3>
              <ul className="list-disc space-y-1 pl-5 text-sm text-slate-800">
                {data.assumptions.map((a, i) => (
                  <li key={`${a.code}-${a.side ?? ''}-${i}`}>{(ASSUMPTIONS[a.code] ?? (() => a.code))(a.side, a.material, a.what)}</li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {rates.data && rates.data.rows.length > 0 && (
        <section aria-label="Rates" className="space-y-2">
          <h3 className="text-base font-semibold text-slate-900">Rates you can change</h3>
          <p className="text-xs text-slate-600">
            The grey figure is the catalogue's. Type your own price to use it for this project only; the estimate updates when you stop typing.
          </p>
          <div className="overflow-x-auto rounded border border-slate-300 bg-white">
            <table className="w-full min-w-[36rem]">
              <thead>
                <tr className="text-left text-sm text-slate-600">
                  <th className="p-2 font-medium">Material</th>
                  <th className="p-2 font-medium">Price</th>
                  <th className="p-2 font-medium">Labour</th>
                  <th className="p-2 font-medium">Waste</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rates.data.rows.map((row) => (
                  <RateEditor key={`${row.material_id}-${row.rate_per_unit_minor}-${row.labour_rate_minor}-${row.wastage_pct}`}
                    row={row}
                    onSave={(changes) => saveRate.mutate({ row, changes })} />
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {compare.data && compare.data.variants.length > 1 && (
        <section aria-label="Compare designs" className="space-y-2">
          <h3 className="text-base font-semibold text-slate-900">Compare designs</h3>
          <div className="overflow-x-auto rounded border border-slate-300 bg-white">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-600">
                  <th className="p-2 font-medium">Part of the cost</th>
                  {compare.data.variants.map((v) => (
                    <th key={v.variant_id} className="p-2 font-medium">{v.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {compare.data.categories.map((c) => (
                  <tr key={c} className="border-t border-slate-200">
                    <td className="p-2">{c === 'preparation' ? 'Preparation' : c === 'scaffolding' ? 'Scaffolding' : categoryName(c)}</td>
                    {compare.data.variants.map((v) => (
                      <td key={v.variant_id} className="p-2">{formatMoney(v.totals.by_category[c] ?? 0, project.currency)}</td>
                    ))}
                  </tr>
                ))}
                <tr className="border-t border-slate-300 font-semibold">
                  <td className="p-2">Total with extras and GST</td>
                  {compare.data.variants.map((v) => (
                    <td key={v.variant_id} className="p-2">{formatMoney(v.totals.grand_total, project.currency)}</td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}
    </section>
  )
}
