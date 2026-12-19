import { ScanSearch } from 'lucide-react'
import { useId } from 'react'

import type { FindOutcome, FindPhase } from '../../hooks/useFindParts'
import type { FoundPart } from '../../api/segmentation'
import { groupParts } from '../../lib/foundParts'
import { labelInfo } from '../../lib/geometry'
import { Badge, Button, Card, CardBody, CardFooter, CardHeader, Notice, Spinner, Swatch } from '../../ui'

export interface FindPartsCardProps {
  phase: FindPhase
  /** Why "Find the parts for me" cannot be pressed right now (nothing when it can). */
  disabledReason: string | null
  parts: FoundPart[]
  ticked: boolean[]
  /** What happened the last time the ticked parts were added. */
  outcome: FindOutcome | null
  /** The error code of a failed search (never shown, it only picks the words). */
  failure: string | null
  onFind: () => void
  onToggle: (index: number) => void
  /** The row the pointer or the keyboard is on, so the photo can show which outline it is. */
  onHighlight: (index: number | null) => void
  onAdd: () => void
  onDismiss: () => void
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function outcomeText(outcome: FindOutcome): string {
  if (outcome.added === 0) return 'Those parts are already outlined, so nothing new was added.'
  const added = `Added ${plural(outcome.added, 'part', 'parts')}. Check them on the photo and drag any corner that is off.`
  return outcome.skipped > 0
    ? `${added} ${plural(outcome.skipped, 'was', 'were')} already outlined, so we left ${outcome.skipped === 1 ? 'it' : 'them'} out.`
    : added
}

function PartRow({
  part,
  name,
  checked,
  onToggle,
  onHighlight,
}: {
  part: FoundPart
  name: string
  checked: boolean
  onToggle: () => void
  onHighlight: (on: boolean) => void
}) {
  const noteId = useId()
  const info = labelInfo(part.label)
  return (
    <li
      onMouseEnter={() => onHighlight(true)}
      onMouseLeave={() => onHighlight(false)}
      onFocus={() => onHighlight(true)}
      onBlur={() => onHighlight(false)}
    >
      <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-control px-1 py-1 hover:bg-canvas">
        <input
          type="checkbox"
          checked={checked}
          onChange={onToggle}
          aria-describedby={part.note ? noteId : undefined}
          className="size-5 shrink-0 cursor-pointer accent-brand"
        />
        <Swatch hex={info.color} />
        <span className="text-body text-ink">{name}</span>{' '}
        {part.confidence === 'check' && <Badge tone="warn">check this one</Badge>}
      </label>
      {part.note && (
        <p id={noteId} className="mt-0.5 ml-12 text-small text-ink-soft">
          {part.note}
        </p>
      )}
    </li>
  )
}

/** The list of what was found, each part with a tick. Add the ticked ones, or say "Not now". */
function Result({ props }: { props: FindPartsCardProps }) {
  const { parts, ticked } = props
  const groups = groupParts(parts)
  const count = ticked.filter(Boolean).length

  if (parts.length === 0) {
    return (
      <Card as="section" aria-label="Parts we found" className="border-brand">
        <CardBody className="space-y-3 sm:py-4">
          <p className="text-body text-ink">We could not find any parts in this photo. You can outline them yourself.</p>
          <Button size="sm" onClick={props.onDismiss}>
            Close
          </Button>
        </CardBody>
      </Card>
    )
  }

  return (
    <Card as="section" aria-label="Parts we found" className="border-brand">
      <CardHeader
        as="h3"
        title={`We found ${plural(parts.length, 'part', 'parts')}`}
        description="They are drawn on your photo with dashed lines. Tick the ones that are right. Nothing is added until you press the button."
      />
      <CardBody className="space-y-3 sm:pt-3 sm:pb-4">
        {groups.map((group) => (
          <div key={group.id} role="group" aria-label={group.title}>
            <p className="text-label font-medium text-ink-soft">{group.title}</p>
            <ul className="mt-0.5">
              {group.indexes.map((index, k) => {
                const part = parts[index]
                const base = labelInfo(part.label).name
                return (
                  <PartRow
                    key={index}
                    part={part}
                    name={group.indexes.length > 1 ? `${base} ${k + 1}` : base}
                    checked={Boolean(ticked[index])}
                    onToggle={() => props.onToggle(index)}
                    onHighlight={(on) => props.onHighlight(on ? index : null)}
                  />
                )
              })}
            </ul>
          </div>
        ))}
      </CardBody>
      <CardFooter className="max-sm:flex-col-reverse max-sm:items-stretch">
        <Button onClick={props.onDismiss}>Not now</Button>
        <Button variant="primary" disabled={count === 0} onClick={props.onAdd}>
          Add the ticked parts
        </Button>
      </CardFooter>
    </Card>
  )
}

/**
 * "Find the parts for me": one big button above the part buttons. It looks at the photo, then the list of what
 * it found takes the button's place until the parts are added or put away.
 */
export function FindPartsCard(props: FindPartsCardProps) {
  const { phase } = props
  const reasonId = useId()
  if (phase === 'result') return <Result props={props} />

  const running = phase === 'running'
  return (
    <Card as="section" aria-label="Find the parts for me" aria-busy={running} className="border-brand bg-brand-tint">
      <CardBody className="flex flex-col gap-3 sm:py-4">
        <Button
          variant="primary"
          size="lg"
          fullWidth
          icon={<ScanSearch className="size-5" />}
          loading={running}
          disabled={props.disabledReason !== null}
          aria-describedby={props.disabledReason ? reasonId : undefined}
          onClick={props.onFind}
        >
          Find the parts for me
        </Button>
        <p className="text-small text-ink-soft">
          We look at your photo and suggest the parts we can see: walls, windows, doors, balconies, pillars, gates, railings, roof edges and parapets. You check them before they are used.
        </p>
        {props.disabledReason && (
          <p id={reasonId} className="text-small text-ink">
            {props.disabledReason}
          </p>
        )}

        <div aria-live="polite" className="empty:hidden">
          {running && (
            <p className="flex items-start gap-2 text-body text-ink">
              <Spinner size="sm" className="mt-1 text-brand motion-reduce:animate-none" />
              Looking at your photo… this takes about 20 seconds.
            </p>
          )}
          {!running && phase === 'failed' && (
            <Notice
              tone="warn"
              action={
                <Button size="sm" onClick={props.onFind}>
                  Try again
                </Button>
              }
            >
              {props.failure === 'IMAGE_REJECTED'
                ? 'This photo cannot be used. Choose another photo, or outline the parts yourself.'
                : 'Finding parts is not available right now. You can outline them yourself, or try again.'}
            </Notice>
          )}
          {!running && phase === 'idle' && props.outcome && (
            <Notice tone="ok">{outcomeText(props.outcome)}</Notice>
          )}
        </div>
      </CardBody>
    </Card>
  )
}
