import type { Estimate } from '../../api/estimates'
import { Button, Notice } from '../../ui'
import { assumptionViews, type AssumptionFix } from './assumptions'

interface AssumptionsSectionProps {
  assumptions: Estimate['assumptions']
  onFix: (fix: AssumptionFix) => void
}

/** What the estimate takes for granted. Anything that could make the figure wrong is amber and says where to fix it. */
export function AssumptionsSection({ assumptions, onFix }: AssumptionsSectionProps) {
  const views = assumptionViews(assumptions)
  if (views.length === 0) return null
  return (
    <section aria-label="What this estimate assumes" className="space-y-3">
      <div>
        <h3 className="text-heading text-ink">What this estimate assumes</h3>
        <p className="text-small text-ink-soft">The figures above only hold if these are true.</p>
      </div>
      <ul className="grid gap-3 @3xl:grid-cols-2">
        {views.map((view) => (
          <li key={view.key} className="flex">
            <Notice
              tone={view.tone}
              className="w-full"
              action={
                view.fix && (
                  <Button size="sm" onClick={() => onFix(view.fix as AssumptionFix)}>
                    {view.fix.label}
                  </Button>
                )
              }
            >
              <p className="text-ink">{view.text}</p>
            </Notice>
          </li>
        ))}
      </ul>
    </section>
  )
}
