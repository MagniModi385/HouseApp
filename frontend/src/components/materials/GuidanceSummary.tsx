import { useState } from 'react'

import type { DesignGuidance, DesignWarning } from '../../api/guidance'
import type { Warning } from '../../api/materials'
import {
  CHOOSE_CLIMATE_NUDGE,
  countWarnings,
  severityLabel,
  sortBySeverity,
  summaryText,
  withoutRepeats,
} from '../../lib/guidance'
import { Button, Notice } from '../../ui'

interface GuidanceSummaryProps {
  /** The advice for the design in use; undefined while it loads or when it could not be loaded. */
  guidance: DesignGuidance | undefined
  /** Does the design have a material on any part? */
  hasMaterials: boolean
  /** The warnings the "What to buy" card already shows; the same ones are not listed twice. */
  quantityWarnings: Warning[]
  /** Takes the person to where the climate is chosen. */
  onChooseClimate?: () => void
}

const SHOWN_AT_FIRST = 3

/** What the rules say about the design in use: the climate nudge, and the warnings, worst first. */
export function GuidanceSummary({ guidance, hasMaterials, quantityWarnings, onChooseClimate }: GuidanceSummaryProps) {
  const [all, setAll] = useState(false)
  if (!guidance) return null

  const warnings = sortBySeverity(withoutRepeats<DesignWarning>(guidance.warnings, quantityWarnings))
  const counts = countWarnings(warnings)
  // what the rules found in all, before the ones "What to buy" already shows were left out
  const found = countWarnings(guidance.warnings)
  const shown = all ? warnings : warnings.slice(0, SHOWN_AT_FIRST)

  return (
    <div className="space-y-3">
      {!guidance.climate_chosen && (
        <Notice
          tone="info"
          title={CHOOSE_CLIMATE_NUDGE}
          action={
            onChooseClimate && (
              <Button size="sm" onClick={onChooseClimate}>
                Choose your climate
              </Button>
            )
          }
        >
          {guidance.climate_about}
        </Notice>
      )}

      {hasMaterials &&
        (counts.total > 0 ? (
          <Notice
            tone={counts.caution > 0 ? 'bad' : 'warn'}
            title={`${counts.total} ${counts.total === 1 ? 'thing' : 'things'} to check in this design`}
          >
            <p>{summaryText(counts)}</p>
            <ul className="mt-2 space-y-2" aria-label="Things to check">
              {shown.map((w, i) => (
                <li key={`${w.code}-${w.region_id ?? w.side_id ?? ''}-${i}`} className="flex items-start gap-2">
                  <span
                    className={
                      'mt-0.5 inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-label font-medium whitespace-nowrap text-white ' +
                      (w.severity === 'caution' ? 'bg-bad' : 'bg-warn')
                    }
                  >
                    {severityLabel(w.severity)}
                  </span>
                  <p className="min-w-0 flex-1">
                    <span className="font-medium text-ink">{w.part}</span> <span>{w.message}</span>
                  </p>
                </li>
              ))}
            </ul>
            {warnings.length > SHOWN_AT_FIRST && (
              <Button size="sm" variant="ghost" className="mt-1 -ml-3" onClick={() => setAll((v) => !v)}>
                {all ? 'Show fewer' : `Show all ${warnings.length}`}
              </Button>
            )}
          </Notice>
        ) : found.total > 0 ? (
          <Notice
            tone={found.caution > 0 ? 'bad' : 'warn'}
            title={`${found.total} ${found.total === 1 ? 'thing' : 'things'} to check in this design`}
          >
            {summaryText(found)}. {found.total === 1 ? 'It is' : 'They are'} listed under What to buy.
          </Notice>
        ) : (
          <Notice tone="ok" title="No concerns about the materials you chose">
            The rules found nothing to warn you about.
          </Notice>
        ))}

      {hasMaterials && (
        <p className="text-small text-ink-soft">
          This is general advice from simple rules, not a survey of your house. For the final word, ask someone who has
          seen the building.
        </p>
      )}
    </div>
  )
}
