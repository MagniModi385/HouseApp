import { Check, LoaderCircle, RotateCcw } from 'lucide-react'
import type { ReactNode } from 'react'

import type { AssistMode } from '../../hooks/useAssist'
import { labelInfo } from '../../lib/geometry'
import { Button, Card, CardBody, CardFooter, CardHeader, Checkbox, cn, Swatch } from '../../ui'

export interface AssistCardProps {
  /** The part being outlined (its name is used in the instructions). */
  label: string
  mode: AssistMode
  onMode: (mode: AssistMode) => void
  leaveOut: boolean
  onLeaveOut: (value: boolean) => void
  /** Nothing to leave out of until a click or a box has been placed. */
  canLeaveOut: boolean
  busy: boolean
  hasSuggestion: boolean
  /** The first corner of a box has been clicked. */
  cornerPlaced: boolean
  /** The part chosen can be outlined with help (railings and roof edges cannot). */
  usable: boolean
  onUse: () => void
  onReset: () => void
  onCancel: () => void
}

function ModeOption({
  id,
  checked,
  onSelect,
  title,
  help,
}: {
  id: string
  checked: boolean
  onSelect: () => void
  title: string
  help: ReactNode
}) {
  return (
    <div
      className={cn(
        'rounded-control border p-3 transition-colors',
        checked ? 'border-brand bg-brand-tint' : 'border-line-strong bg-surface hover:bg-canvas',
      )}
    >
      <label className="flex cursor-pointer items-center gap-3 font-medium text-ink">
        <input
          type="radio"
          name="assist-mode"
          checked={checked}
          onChange={onSelect}
          aria-describedby={`${id}-help`}
          className="size-5 shrink-0 cursor-pointer accent-brand"
        />
        {title}
      </label>
      <p id={`${id}-help`} className="mt-0.5 pl-8 text-small text-ink-soft">
        {help}
      </p>
    </div>
  )
}

/** "Outline with help": point at the part, review the suggestion, keep it or try again. */
export function AssistCard(props: AssistCardProps) {
  const info = labelInfo(props.label)
  const name = info.name.toLowerCase()
  const message = props.busy
    ? 'Working out the outline…'
    : props.hasSuggestion
      ? 'Here is a suggested outline. Use it, or click again to improve it.'
      : props.mode === 'box'
        ? props.cornerPlaced
          ? 'Now click the opposite corner of the box.'
          : `Click one corner of a box around the ${name}.`
        : `Click on the ${name}.`

  return (
    <Card as="section" aria-label="Outline with help" className="border-brand">
      <CardHeader
        as="h3"
        title={
          <span className="inline-flex items-center gap-2">
            <Swatch hex={info.color} /> Outline with help
          </span>
        }
        description="Point at the part and the app suggests its outline. Nothing is added until you press Use this outline."
      />
      <CardBody className="space-y-4 sm:pt-4 sm:pb-4">
        <fieldset className="space-y-2">
          <legend className="sr-only">How to point at the part</legend>
          <ModeOption
            id="assist-click"
            checked={props.mode === 'click'}
            onSelect={() => props.onMode('click')}
            title="Click on the part"
            help="One click on the part. Quickest for windows, doors and walls."
          />
          <ModeOption
            id="assist-box"
            checked={props.mode === 'box'}
            onSelect={() => props.onMode('box')}
            title="Draw a box around it"
            help="Click two opposite corners. Better when a click picks the wrong thing."
          />
        </fieldset>

        <div
          className={cn(
            'flex items-start gap-2 rounded-control p-3 text-body',
            props.hasSuggestion ? 'bg-ok-tint text-ink' : 'bg-canvas text-ink',
          )}
        >
          {props.busy ? (
            <LoaderCircle
              aria-hidden="true"
              className="mt-0.5 size-5 shrink-0 animate-spin text-brand motion-reduce:animate-none"
            />
          ) : props.hasSuggestion ? (
            <Check aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ok" />
          ) : null}
          <p role="status">{message}</p>
        </div>

        <Checkbox
          label="The next click marks what to leave out"
          description="If the outline takes in too much, tick this and click on what does not belong."
          checked={props.leaveOut}
          disabled={!props.canLeaveOut}
          onChange={(e) => props.onLeaveOut(e.target.checked)}
        />

        {!props.usable && (
          <p className="text-small text-warn">Railings and roof edges are drawn by hand. Choose another part.</p>
        )}
      </CardBody>
      <CardFooter className="flex-nowrap gap-2 max-sm:flex-wrap">
        <Button size="sm" onClick={props.onCancel}>
          Cancel
        </Button>
        <Button size="sm" icon={<RotateCcw className="size-4" />} onClick={props.onReset}>
          Start again
        </Button>
        <Button
          size="sm"
          variant="primary"
          icon={<Check className="size-4" />}
          disabled={!props.hasSuggestion || props.busy || !props.usable}
          onClick={props.onUse}
        >
          Use this outline
        </Button>
      </CardFooter>
      <p className="border-t border-line px-4 py-3 text-small text-ink-soft sm:px-6">
        The outline is a suggestion. You can move its corners afterwards, like any other outline.
      </p>
    </Card>
  )
}
