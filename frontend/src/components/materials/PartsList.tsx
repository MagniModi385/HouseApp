import type { PartGuidance } from '../../api/guidance'
import type { Assignment, Material } from '../../api/materials'
import { formatArea, formatLength, type DisplayUnits } from '../../lib/geometry'
import { oneLineReason } from '../../lib/guidance'
import type { Part } from '../../lib/materials'
import { shownColour } from '../../lib/materials'
import { Button, cn, Swatch } from '../../ui'
import { VerdictBadge } from './VerdictBadge'

export interface PartRow {
  part: Part
  assignment: Assignment | undefined
  material: Material | undefined
  /** What the rules say about this part; undefined while that loads or if it could not. */
  guidance: PartGuidance | undefined
}

interface PartsListProps {
  rows: PartRow[]
  units: DisplayUnits
  hovered: string | null
  onHover: (key: string | null) => void
  /** Open the picker for a part; `materialId` starts it on a suggested material. */
  onChoose: (key: string, materialId?: string) => void
}

function sizeText(part: Part, units: DisplayUnits): string {
  if (part.areaM2 == null) return 'Not measured yet'
  return part.lengthM != null && part.lengthM > 0 ? formatLength(part.lengthM, units) : formatArea(part.areaM2, units)
}

/** The parts of the house that can take a material, each with what it has now and what is suggested. */
export function PartsList({ rows, units, hovered, onHover, onChoose }: PartsListProps) {
  return (
    <ul aria-label="Parts of the house" className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
      {rows.map(({ part, assignment, material, guidance }) => {
        const colour = shownColour(assignment, material)
        const assigned = material && assignment ? guidance?.assigned : null
        // The material already in use is not suggested again, and a part that already has a good choice
        // is left in peace.
        const suggestions =
          assigned?.verdict === 'good' ? [] : (guidance?.recommendations ?? []).filter((r) => r.slug !== material?.slug)
        return (
          <li
            key={part.key}
            data-part-row={part.key}
            onPointerEnter={(e) => e.pointerType !== 'touch' && onHover(part.key)}
            onPointerLeave={() => onHover(null)}
            onFocusCapture={() => onHover(part.key)}
            onBlurCapture={() => onHover(null)}
            className={cn('p-3 transition-colors sm:p-4', hovered === part.key && 'bg-brand-tint')}
          >
            <div className="flex items-start gap-3">
              {colour ? (
                <Swatch hex={colour} size="lg" className="mt-0.5" />
              ) : (
                <span
                  aria-hidden="true"
                  className="mt-0.5 inline-block size-10 shrink-0 rounded-[0.3rem] border-2 border-dashed border-line-strong"
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-body font-medium text-ink">{part.name}</p>
                <p className="text-small text-ink-soft">{sizeText(part, units)}</p>
                {material ? (
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-body text-ink">
                    <span>{material.name}</span>
                    {assignment?.options.colour_name && (
                      <span className="text-small text-ink-soft">{assignment.options.colour_name}</span>
                    )}
                    {assigned && <VerdictBadge verdict={assigned.verdict} label={assigned.verdict_label} />}
                  </p>
                ) : (
                  <p className="mt-1 text-body text-ink-soft">No material</p>
                )}
              </div>
              <Button
                size="sm"
                variant={material ? 'secondary' : 'primary'}
                data-part-button={part.key}
                aria-label={`${material ? 'Change' : 'Choose'} material for ${part.name}`}
                onClick={() => onChoose(part.key)}
              >
                {material ? 'Change' : 'Choose'}
              </Button>
            </div>

            {suggestions.length > 0 ? (
              <div role="group" aria-label={`Suggested for ${part.name}`} className="mt-3 pl-[3.25rem]">
                <p className="mb-1.5 text-label text-ink-soft">{material ? 'Other good options' : 'Suggested for this part'}</p>
                <div className="-mr-3 flex snap-x gap-2 overflow-x-auto pr-3 pb-1 sm:-mr-4 sm:pr-4">
                  {suggestions.map((s) => (
                    <button
                      key={s.slug}
                      type="button"
                      onClick={() => onChoose(part.key, s.material_id ?? undefined)}
                      className="flex min-h-11 w-40 shrink-0 snap-start flex-col items-start gap-1 rounded-control border border-line-strong bg-surface p-2.5 text-left transition-colors hover:border-brand hover:bg-brand-tint"
                    >
                      <span className="text-small font-semibold text-ink">{s.name}</span>
                      <VerdictBadge verdict={s.verdict} label={s.verdict_label} />
                      <span className="line-clamp-2 text-small text-ink-soft">{oneLineReason(s)}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              guidance?.note &&
              !assigned && <p className="mt-2 pl-[3.25rem] text-small text-ink-soft">{guidance.note}</p>
            )}
          </li>
        )
      })}
    </ul>
  )
}
