import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { listVariants } from '../api/materials'
import type { Project } from '../api/projects'
import { listReports, makeReport, reportLink, type Report } from '../api/reports'
import { errorCode } from '../lib/apiError'
import { showErrorToast } from '../lib/toastError'
import { inputClass, primaryButtonClass, secondaryButtonClass } from './FormField'

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

const size = (bytes: number | null) =>
  bytes == null ? '' : bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`

function Row({ report }: { report: Report }) {
  const download = useMutation({
    mutationFn: () => reportLink(report.id),
    onSuccess: ({ url }) => window.open(url, '_blank', 'noopener'),
    onError: (e) => showErrorToast(errorCode(e)),
  })
  const working = report.status === 'queued' || report.status === 'running'
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 p-3 first:border-t-0">
      <div>
        <p className="text-sm font-medium text-slate-900">{report.variant_name}</p>
        <p className="text-xs text-slate-600">
          {when(report.created_at)}
          {report.status === 'succeeded' && ` · ${size(report.size_bytes)}`}
        </p>
      </div>
      <div className="flex items-center gap-3">
        {working && (
          <span role="status" className="text-sm text-slate-700">
            Making the report…
          </span>
        )}
        {report.status === 'failed' && (
          <span role="alert" className="text-sm text-red-800">
            It could not be made. Try again.
          </span>
        )}
        {report.status === 'succeeded' && (
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={download.isPending}
            aria-label={`Download the report for ${report.variant_name}, ${when(report.created_at)}`}
            onClick={() => download.mutate()}
          >
            Download PDF
          </button>
        )}
      </div>
    </li>
  )
}

export function ReportStep({ project }: { project: Project }) {
  const queryClient = useQueryClient()
  const variants = useQuery({ queryKey: ['variants', project.id], queryFn: () => listVariants(project.id) })
  const [picked, setPicked] = useState<string | null>(null)
  const variantId = picked && variants.data?.some((v) => v.id === picked) ? picked : (variants.data?.[0]?.id ?? null)

  const reports = useQuery({
    queryKey: ['reports', project.id],
    queryFn: () => listReports(project.id),
    refetchInterval: (query) =>
      query.state.data?.some((r) => r.status === 'queued' || r.status === 'running') ? 2000 : false,
  })

  const make = useMutation({
    mutationFn: () => makeReport(variantId as string),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['reports', project.id] }),
    onError: (e) => showErrorToast(errorCode(e)),
  })

  if (variants.isPending) return <p className="text-slate-600">Loading…</p>
  if (variants.isError) return <p className="text-red-800">The designs could not be loaded. Try again in a moment.</p>
  if (!variantId) return <p className="text-sm text-slate-700">Make a design and choose materials in step 5 first.</p>

  const list = reports.data ?? []
  const busy = make.isPending || list.some((r) => r.variant_id === variantId && (r.status === 'queued' || r.status === 'running'))

  return (
    <section aria-label="Report" className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Report</h2>
        <p className="text-sm text-slate-600">
          A PDF you can keep or give to a contractor: photos, the new design, measurements, what to buy, the cost, and a
          blank page for their notes. Out-of-date previews and estimates are refreshed first, so it can take a minute.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-4">
        <div>
          <label htmlFor="report-design" className="mb-1 block text-sm font-medium text-slate-800">
            Design
          </label>
          <select id="report-design" className={`${inputClass} w-56`} value={variantId} onChange={(e) => setPicked(e.target.value)}>
            {variants.data.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </div>
        <button type="button" className={primaryButtonClass} disabled={busy} onClick={() => make.mutate()}>
          Make a report
        </button>
      </div>

      <section aria-label="Earlier reports" className="space-y-2">
        <h3 className="text-base font-semibold text-slate-900">Your reports</h3>
        {reports.isPending ? (
          <p className="text-slate-600">Loading…</p>
        ) : list.length === 0 ? (
          <p className="text-sm text-slate-700">No reports yet.</p>
        ) : (
          <ul className="rounded border border-slate-300 bg-white">
            {list.map((r) => (
              <Row key={r.id} report={r} />
            ))}
          </ul>
        )}
        <p className="text-xs text-slate-600">A new report never replaces an old one, so you can compare them.</p>
      </section>
    </section>
  )
}
