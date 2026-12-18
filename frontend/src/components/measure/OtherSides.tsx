import type { SideInfo } from '../../api/geometry'
import { measuredSides, sideLabel, undecidedSides } from '../../lib/sides'
import { Button, Card, CardBody } from '../../ui'

export interface SideChange {
  id: string
  changes: Partial<SideInfo>
}

/** "the front", "the front and the left side": the sides spoken of in a sentence. */
function nameThem(sides: SideInfo[]): string {
  const names = sides.map((s) => `the ${sideLabel(s.name).toLowerCase()}`)
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]
}

interface Props {
  sides: SideInfo[]
  busy: boolean
  onApply: (changes: SideChange[]) => void
}

/**
 * One calm paragraph when only some sides of the house have a photo. Nothing at all when every side has one,
 * or when the owner already said what to do with the rest.
 */
export function OtherSides({ sides, busy, onApply }: Props) {
  const undecided = undecidedSides(sides)
  const measured = measuredSides(sides)
  if (undecided.length === 0 || measured.length === 0) return null

  // copy from the front when it is measured, else from the first side that is
  const source = measured.find((s) => s.name === 'front') ?? measured[0]
  const one = measured.length === 1

  return (
    <Card as="section" aria-label="Other sides of the house">
      <CardBody className="space-y-3 sm:py-4">
        <p className="text-body text-ink">
          Only {nameThem(measured)} {one ? 'is' : 'are'} measured, so the estimate covers just {one ? 'that' : 'those'}.
        </p>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button
            variant="primary"
            loading={busy}
            className="py-2 whitespace-normal! text-left"
            onClick={() =>
              onApply(undecided.map((s) => ({ id: s.id, changes: { mode: 'copy', copy_of_side_id: source.id } })))
            }
          >
            Treat the other sides as the same as the {sideLabel(source.name).toLowerCase()}
          </Button>
          <Button
            disabled={busy}
            className="py-2 whitespace-normal!"
            onClick={() => onApply(undecided.map((s) => ({ id: s.id, changes: { mode: 'excluded' } })))}
          >
            Leave the other sides out
          </Button>
        </div>
      </CardBody>
    </Card>
  )
}
