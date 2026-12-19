import { ChevronLeft } from 'lucide-react'
import { Link } from 'react-router-dom'

import type { Project } from '../api/projects'
import { M2_TO_SQFT } from '../lib/geometry'
import { formatMoney } from '../lib/money'
import { Badge, Container, Select, Stat } from '../ui'
import { SaveStateIndicator } from './SaveStateIndicator'
import { wallAreaM2 } from './stepStatus'
import type { ProjectOverview } from './useProjectOverview'

interface WorkspaceHeaderProps {
  project: Project
  overview: ProjectOverview
  onDesignChange: (id: string) => void
  /** The open step: some steps show the save state beside their own Save button instead. */
  step?: string
}

/** Whole rupees: the header is a summary, the estimate step has the paise. */
const rupees = (minor: number, currency: string) => formatMoney(Math.round(minor / 100) * 100, currency)

const number = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 0 })

function areaStat(project: Project, overview: ProjectOverview) {
  const m2 = overview.measurements ? wallAreaM2(overview.measurements) : 0
  if (m2 <= 0) {
    return { value: '—', hint: overview.measurements ? 'Not measured yet' : undefined }
  }
  const sqft = `${number(m2 * M2_TO_SQFT)} sq ft`
  const sqm = `${m2.toLocaleString('en-IN', { maximumFractionDigits: 1 })} m²`
  // The project's own unit first, the other one under it.
  const [first, second] = project.display_units === 'imperial' ? [sqft, sqm] : [sqm, sqft]
  return { value: first, hint: second }
}

function estimateStat(overview: ProjectOverview, currency: string) {
  const { estimate } = overview
  if (!estimate) {
    return { value: '—', hint: estimate === null ? 'Not worked out yet' : undefined }
  }
  const { grand_total, low, high } = estimate.totals
  return {
    value: rupees(grand_total, currency),
    hint: (
      <>
        {rupees(low, currency)} to {rupees(high, currency)}
        {estimate.stale && (
          <>
            {' '}
            <Badge tone="warn">Estimate out of date</Badge>
          </>
        )}
      </>
    ),
  }
}

/** The strip above the steps: where you are, the design in use, the area, the cost, and whether your work is kept. */
export function WorkspaceHeader({ project, overview, onDesignChange, step }: WorkspaceHeaderProps) {
  const area = areaStat(project, overview)
  const estimate = estimateStat(overview, project.currency)
  const designs = overview.designs ?? []

  return (
    <div className="border-b border-line bg-surface md:sticky md:top-[var(--app-bar-h)] md:z-30">
      <Container
        width="wide"
        className="flex flex-wrap items-center gap-x-8 gap-y-2 py-3 md:min-h-[var(--ws-header-h)] md:flex-nowrap"
      >
        <div className="order-1 flex min-w-0 flex-1 items-center gap-2 md:max-w-80 md:flex-none">
          <Link
            to="/"
            aria-label="Back to all projects"
            title="Back to all projects"
            className="-ml-2 inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink-soft hover:bg-canvas hover:text-ink sm:size-10"
          >
            <ChevronLeft aria-hidden="true" className="size-5" />
          </Link>
          <h1 className="min-w-0 truncate text-title text-ink">{project.name}</h1>
        </div>

        {/* On a phone the three facts share one row under the title; on a wide screen they follow it. */}
        <div className="order-3 grid w-full grid-cols-3 items-end gap-3 md:order-2 md:flex md:w-auto md:gap-8">
          {designs.length > 0 && (
            <div className="min-w-0">
              <label htmlFor="design-switcher" className="block text-label text-ink-soft">
                Design in use
              </label>
              <Select
                id="design-switcher"
                value={overview.design?.id ?? ''}
                onChange={(event) => onDesignChange(event.target.value)}
                wrapperClassName="md:w-44"
                className="min-h-9 pr-8 pl-2 sm:min-h-9 md:pl-3"
              >
                {designs.map((design) => (
                  <option key={design.id} value={design.id}>
                    {design.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
          <Stat label="Area" value={area.value} hint={area.hint} size="sm" className="[&>div:last-child]:max-sm:hidden" />
          <Stat
            label="Estimate"
            value={estimate.value}
            hint={estimate.hint}
            size="sm"
            className="[&>div:last-child]:max-sm:hidden"
          />
        </div>

        <div className="order-2 md:order-3 md:ml-auto">
          {/* the outline and measure steps show the same words next to their Save button */}
          {step !== 'regions' && step !== 'measure' && <SaveStateIndicator />}
        </div>
      </Container>
    </div>
  )
}
