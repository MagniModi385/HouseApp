import { Info } from 'lucide-react'

import { LABELS, labelInfo } from '../../lib/geometry'
import { Card, CardBody, Swatch, cn } from '../../ui'
import { MoreOptions } from '../MoreOptions'

/** The three parts nearly every house has: big buttons. */
const MAIN = ['wall', 'window', 'door']
/** The other parts the brief asks for: visible, but smaller. */
const SECOND = ['balcony', 'pillar', 'gate', 'railing', 'roof', 'parapet']
/** What is left folded away under "More parts". */
const OTHER = LABELS.filter((l) => !MAIN.includes(l.id) && !SECOND.includes(l.id) && l.id !== 'roof_edge')

/** The words on a button, where they are not the part's usual name. */
const BUTTON_NAMES: Record<string, string> = { pillar: 'Pillar or column' }

interface PartButtonsProps {
  /** The part chosen last. */
  label: string
  /** The drawing (or outlining) tool is on for that part. */
  armed: boolean
  /** Choosing a part starts drawing it at once. */
  onChoose: (label: string) => void
  /** Whether the segmentation service is there. */
  assistAvailable: boolean
  /** The buttons rest while the app is looking at the photo for the parts. */
  disabled?: boolean
}

function PartButton({
  id,
  armed,
  big,
  disabled,
  onChoose,
}: {
  id: string
  armed: boolean
  big?: boolean
  disabled?: boolean
  onChoose: (label: string) => void
}) {
  const info = labelInfo(id)
  const name = BUTTON_NAMES[id] ?? info.name
  return (
    <button
      type="button"
      aria-pressed={armed}
      disabled={disabled}
      onClick={() => onChoose(id)}
      className={cn(
        'disabled:cursor-not-allowed disabled:opacity-50 flex items-center justify-center gap-2 rounded-control border px-3 text-left font-medium transition-colors',
        big ? 'min-h-14 flex-col text-body' : 'min-h-11 justify-start text-small',
        armed
          ? 'border-brand bg-brand-tint text-brand-strong'
          : 'border-line-strong bg-surface text-ink hover:bg-canvas',
      )}
    >
      <Swatch hex={info.color} size={big ? 'md' : 'sm'} />
      <span className={cn(big && 'text-center')}>{name}</span>
    </button>
  )
}

/**
 * What are you about to outline? Three big buttons for the walls, windows and doors, a second row for the other parts
 * the brief names (balcony, pillar, gate, railing, roof edge, parapet), and a few rarer ones folded away.
 */
export function PartButtons({ label, armed, onChoose, assistAvailable, disabled }: PartButtonsProps) {
  const info = labelInfo(label)
  const otherChosen = armed && OTHER.some((l) => l.id === label)

  return (
    <Card as="section" aria-label="What to outline">
      <CardBody className="space-y-3 sm:py-4">
        <div role="group" aria-label="What do you want to outline?">
          <p className="mb-2 text-label font-medium text-ink">What do you want to outline?</p>
          <div className="grid grid-cols-3 gap-2">
            {MAIN.map((id) => (
              <PartButton key={id} id={id} big disabled={disabled} armed={armed && label === id} onChoose={onChoose} />
            ))}
          </div>
        </div>

        <div role="group" aria-label="Other parts of the house">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {SECOND.map((id) => (
              <PartButton key={id} id={id} disabled={disabled} armed={armed && label === id} onChoose={onChoose} />
            ))}
          </div>
        </div>

        <MoreOptions label="More parts" defaultOpen={otherChosen}>
          <div role="group" aria-label="More parts to outline" className="grid grid-cols-2 gap-2">
            {OTHER.map((l) => (
              <PartButton key={l.id} id={l.id} disabled={disabled} armed={armed && label === l.id} onChoose={onChoose} />
            ))}
          </div>
          <p className="text-small text-ink-soft">
            Part of a wall: one stretch with a different finish, such as stone on the lower half. Compound wall: the
            wall around the plot. Tree, car or pole in front: something that hides the wall, so the new colours stay
            behind it.
          </p>
        </MoreOptions>

        {armed && <p className="text-small text-ink-soft">{info.help}</p>}
        {!assistAvailable && (
          <p className="flex items-start gap-2 text-small text-ink-soft">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            Outline with help is not available right now. Draw the parts by hand.
          </p>
        )}
        {assistAvailable && info.kind !== 'polygon' && (
          <p className="flex items-start gap-2 text-small text-ink-soft">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            Railings and roof edges are drawn by hand: click along the line, then press Finish outline.
          </p>
        )}
      </CardBody>
    </Card>
  )
}
