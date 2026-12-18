import { useMutation } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Check, Clock, Download, FileText, TriangleExclamationPoint } from 'lucide-react'

import { reportLink, type Report } from '../../api/reports'
import { errorCode } from '../../lib/apiError'
import { showErrorToast } from '../../lib/toastError'
import { Badge, Button, Card, CardHeader, EmptyState, Skeleton, Spinner, Table, type TableColumn } from '../../ui'
import { formatSize, formatWhen } from '../format'

function StatusBadge({ report }: { report: Report }) {
  switch (report.status) {
    case 'succeeded':
      return (
        <Badge tone="ok" icon={<Check aria-hidden="true" />}>
          Ready
        </Badge>
      )
    case 'running':
      return (
        <Badge tone="brand" icon={<Spinner size="sm" />}>
          Making it
        </Badge>
      )
    case 'queued':
      return (
        <Badge icon={<Clock aria-hidden="true" />}>Waiting to start</Badge>
      )
    default:
      return (
        <Badge tone="bad" icon={<TriangleExclamationPoint aria-hidden="true" />}>
          Could not be made
        </Badge>
      )
  }
}

function DownloadButton({ report }: { report: Report }) {
  const download = useMutation({
    mutationFn: () => reportLink(report.id),
    onSuccess: ({ url }) => window.open(url, '_blank', 'noopener'),
    onError: (e) => showErrorToast(errorCode(e)),
  })
  if (report.status !== 'succeeded') return null
  return (
    <Button
      size="sm"
      icon={<Download />}
      loading={download.isPending}
      aria-label={`Download the report for ${report.variant_name}, ${formatWhen(report.created_at)}`}
      onClick={() => download.mutate()}
    >
      Download PDF
    </Button>
  )
}

const COLUMNS: TableColumn<Report>[] = [
  { key: 'design', header: 'Design', rowHeader: true, cell: (r) => r.variant_name },
  { key: 'made', header: 'Made', cell: (r) => formatWhen(r.created_at) },
  { key: 'size', header: 'Size', align: 'right', cell: (r) => (r.status === 'succeeded' ? formatSize(r.size_bytes) : '') },
  { key: 'status', header: 'Status', cell: (r) => <StatusBadge report={r} /> },
  { key: 'download', header: 'Download', hideHeader: true, align: 'right', cell: (r) => <DownloadButton report={r} /> },
]

interface ReportListProps {
  /** Newest first. undefined while loading. */
  reports: Report[] | undefined
  /** Shown instead of the table when loading failed. */
  error?: ReactNode
}

/** Every report made for this project, newest first, each with its own download. */
export function ReportList({ reports, error }: ReportListProps) {
  return (
    <Card as="section" aria-label="Earlier reports" className="overflow-hidden">
      <CardHeader
        as="h3"
        title="Your reports"
        description="A new report never replaces an old one, so you can compare them."
      />
      <div className="mt-3 px-4 pb-3 sm:px-3">
        {error ? (
          <div className="px-3 pt-1 sm:px-3">{error}</div>
        ) : reports === undefined ? (
          <div className="space-y-3 px-3 py-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : (
          <Table
            caption="Reports made for this project"
            columns={COLUMNS}
            rows={reports}
            rowKey={(r) => r.id}
            empty={
              <div className="px-3 py-2 sm:px-3">
                <EmptyState as="h3" icon={<FileText />} title="No reports yet" className="py-8">
                  Press Make a report. It is kept here, so you can download it again whenever you like.
                </EmptyState>
              </div>
            }
          />
        )}
      </div>
    </Card>
  )
}
