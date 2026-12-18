import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Calculator, RefreshCw } from 'lucide-react'

import {
  compareDesigns,
  getEstimate,
  getRates,
  makeEstimate,
  putRates,
  type RateRow,
} from '../api/estimates'
import type { Variant } from '../api/materials'
import type { Project } from '../api/projects'
import { getErrorCopy } from '../i18n/errors'
import { errorCode } from '../lib/apiError'
import { Badge, Button, EmptyState, Notice, Skeleton, type SaveStateValue } from '../ui'
import { useReportSaveState } from '../workspace'
import { DesignGate } from './DesignGate'
import { AssumptionsSection } from './estimate/AssumptionsSection'
import { CategoryBars, TotalsCard } from './estimate/BreakdownCards'
import { CompareCard } from './estimate/CompareCard'
import { EstimateSkeleton } from './estimate/EstimateSkeleton'
import { groupByCategory } from './estimate/estimateModel'
import { LinesCard } from './estimate/LinesCard'
import { RatesCard } from './estimate/RatesCard'
import { SummaryCard } from './estimate/SummaryCard'
import type { AssumptionFix } from './estimate/assumptions'
import { formatWhen } from './format'
import { useGoToStep } from './useGoToStep'

/** The header's save indicator for this screen. A component of its own so it only reports once there is something to report on. */
function EstimateSaveState({ state, label }: { state: SaveStateValue; label: string }) {
  useReportSaveState(state, label)
  return null
}

function ErrorNotice({ error, title, onRetry, retrying }: { error: unknown; title: string; onRetry: () => void; retrying?: boolean }) {
  const copy = getErrorCopy(errorCode(error))
  return (
    <Notice
      tone="bad"
      role="alert"
      title={title}
      action={
        <Button size="sm" loading={retrying} onClick={onRetry}>
          Try again
        </Button>
      }
    >
      {copy.message} {copy.fix}
    </Notice>
  )
}

function EstimateBody({ project, design, designs }: { project: Project; design: Variant; designs: Variant[] }) {
  const queryClient = useQueryClient()
  const goToStep = useGoToStep()
  const variantId = design.id

  const estimate = useQuery({
    queryKey: ['estimate', variantId, project.version],
    queryFn: () => getEstimate(variantId),
  })
  const rates = useQuery({
    queryKey: ['rates', project.id, project.version],
    queryFn: () => getRates(project.id),
  })
  const data = estimate.data
  const compare = useQuery({
    queryKey: ['compare', project.id, designs.map((v) => v.id).join(','), project.version, data?.id],
    queryFn: () => compareDesigns(project.id, designs.map((v) => v.id)),
    enabled: designs.length > 1 && data != null,
    // keep showing the table while the figures are refreshed after a rate changes
    placeholderData: keepPreviousData,
  })

  const make = useMutation({
    mutationFn: () => makeEstimate(variantId),
    onSuccess: (made) => {
      queryClient.setQueryData(['estimate', variantId, project.version], made)
      void queryClient.invalidateQueries({ queryKey: ['compare', project.id] })
    },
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
    onSuccess: (saved) => {
      queryClient.setQueryData(['rates', project.id, project.version], saved)
      if (data) make.mutate() // the totals follow the new rate
    },
  })

  function onFix(fix: AssumptionFix) {
    if ('rates' in fix) {
      const card = document.getElementById('estimate-rates')
      card?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
      card?.querySelector('input')?.focus({ preventScroll: true })
    } else {
      goToStep?.(fix.step)
    }
  }

  // What the header's save indicator says.
  const failed = make.isError || saveRate.isError || estimate.isError
  const saving = make.isPending || saveRate.isPending
  const saveState = failed ? 'failed' : saving ? 'saving' : data && !data.stale ? 'saved' : 'stale'
  const saveLabel = failed
    ? estimate.isError && !make.isError && !saveRate.isError
      ? 'Estimate could not be loaded'
      : "Couldn't update the estimate"
    : saving
      ? 'Updating the estimate…'
      : data
        ? data.stale
          ? 'Estimate needs updating'
          : 'Estimate is up to date'
        : 'No estimate yet'

  if (estimate.isPending) return <EstimateSkeleton />
  if (estimate.isError) {
    return (
      <>
        <EstimateSaveState state={saveState} label={saveLabel} />
        <ErrorNotice
          error={estimate.error}
          title="The estimate could not be loaded"
          onRetry={() => void estimate.refetch()}
          retrying={estimate.isFetching}
        />
      </>
    )
  }

  const makeError = make.isError && (
    <ErrorNotice error={make.error} title="The estimate could not be worked out" onRetry={() => make.mutate()} retrying={make.isPending} />
  )

  if (!data) {
    return (
      <>
        <EstimateSaveState state={saveState} label={saveLabel} />
        {makeError}
        <EmptyState
          icon={<Calculator />}
          title={`No estimate yet for ${design.name}`}
          action={
            <div className="flex flex-col items-center gap-3">
              <Button variant="primary" loading={make.isPending} onClick={() => make.mutate()}>
                Work out the estimate
              </Button>
              {make.isPending && (
                <span role="status" className="text-small text-ink-soft">
                  Working out the estimate…
                </span>
              )}
            </div>
          }
        >
          We will add up the materials, labour, preparation and the extras for this design, and show where the money goes.
        </EmptyState>
      </>
    )
  }

  const groups = groupByCategory(data.lines)
  const rateRows = rates.data?.rows ?? []

  return (
    <>
      <EstimateSaveState state={saveState} label={saveLabel} />

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-title text-ink">Estimate for {design.name}</h3>
            {data.stale && (
              <Badge tone="warn" icon={<RefreshCw aria-hidden="true" />}>
                Out of date
              </Badge>
            )}
          </div>
          <p className="text-small text-ink-soft">
            Worked out {formatWhen(data.created_at)}.
            {designs.length > 1 && ' To look at another design, change it in the bar above.'}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {make.isPending && (
            <span role="status" className="text-small text-ink-soft">
              Working out the estimate…
            </span>
          )}
          <Button
            variant="primary"
            icon={<RefreshCw />}
            loading={make.isPending}
            disabled={!data.stale}
            onClick={() => make.mutate()}
          >
            Update estimate
          </Button>
        </div>
      </div>

      {makeError}

      {data.stale && (
        <Notice tone="warn" title="This estimate is behind your latest choices">
          The materials, measurements, rates or project details changed after it was worked out. Press Update
          estimate to bring the figures up to date.
        </Notice>
      )}

      <SummaryCard estimate={data} displayUnits={project.display_units} />

      <div className="grid gap-4 @4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <CategoryBars groups={groups} currency={data.currency} />
        <TotalsCard estimate={data} contingencyPct={project.contingency_pct} />
      </div>

      <AssumptionsSection assumptions={data.assumptions} onFix={onFix} />

      <section aria-label="The cost line by line" className="space-y-3">
        <div>
          <h3 className="text-heading text-ink">The cost line by line</h3>
          <p className="text-small text-ink-soft">Open a line to see how its amount was worked out.</p>
        </div>
        <div className="space-y-4">
          {groups.map((group) => (
            <LinesCard key={group.category} group={group} currency={data.currency} />
          ))}
        </div>
      </section>

      {rates.isPending ? (
        <Skeleton className="h-40 w-full rounded-card" />
      ) : rates.isError ? (
        <ErrorNotice
          error={rates.error}
          title="The rates could not be loaded"
          onRetry={() => void rates.refetch()}
          retrying={rates.isFetching}
        />
      ) : (
        rateRows.length > 0 && (
          <RatesCard
            rows={rateRows}
            onSave={(row, changes) => saveRate.mutate({ row, changes })}
            notice={
              saveRate.isError && (
                <ErrorNotice
                  error={saveRate.error}
                  title="Your rate could not be saved"
                  onRetry={() => saveRate.variables && saveRate.mutate(saveRate.variables)}
                  retrying={saveRate.isPending}
                />
              )
            }
          />
        )
      )}

      {designs.length > 1 &&
        (compare.data && compare.data.variants.length > 1 ? (
          <CompareCard comparison={compare.data} currency={project.currency} />
        ) : compare.isError ? (
          <ErrorNotice
            error={compare.error}
            title="The comparison could not be loaded"
            onRetry={() => void compare.refetch()}
            retrying={compare.isFetching}
          />
        ) : (
          <Skeleton className="h-40 w-full rounded-card" />
        ))}
    </>
  )
}

export function EstimateStep({ project }: { project: Project }) {
  return (
    <section aria-label="Estimate" className="@container space-y-6">
      <div role="note">
        <Notice tone="warn">
          <p className="font-medium text-ink">
            Advisory estimate, not a quotation. A contractor must measure and quote before any work.
          </p>
        </Notice>
      </div>

      <DesignGate
        projectId={project.id}
        skeleton={<EstimateSkeleton />}
        emptyTitle="Nothing to cost yet"
        what="estimate"
      >
        {(design, designs) => <EstimateBody key={design.id} project={project} design={design} designs={designs} />}
      </DesignGate>
    </section>
  )
}
