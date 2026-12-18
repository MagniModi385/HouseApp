import { Check, X } from 'lucide-react'

import { labelInfo, minPoints } from '../../lib/geometry'
import { Button, Card, CardBody, CardFooter, Swatch } from '../../ui'

interface DrawCardProps {
  label: string
  points: number
  onFinish: () => void
  onCancel: () => void
}

/** Shown while an outline is being drawn: what to do, how far along it is, and how to end it. */
export function DrawCard({ label, points, onFinish, onCancel }: DrawCardProps) {
  const info = labelInfo(label)
  const needed = minPoints(info.kind)
  return (
    <Card as="section" aria-label="Drawing an outline" className="border-brand">
      <CardBody className="space-y-2 sm:py-4">
        <div className="flex items-center gap-2">
          <Swatch hex={info.color} />
          <h3 className="text-heading text-ink">Drawing: {info.name.toLowerCase()}</h3>
        </div>
        <p role="status" className="text-body text-ink-soft">
          Click around the {info.name.toLowerCase()}. Double-click or press Enter to finish.
        </p>
        <p className="text-small text-ink-faint">
          {points === 0
            ? 'No points yet.'
            : points < needed
              ? `${points} ${points === 1 ? 'point' : 'points'} placed. Add at least ${needed - points} more.`
              : `${points} points placed.`}
        </p>
      </CardBody>
      <CardFooter>
        <Button icon={<X className="size-4" />} onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" icon={<Check className="size-4" />} disabled={points < needed} onClick={onFinish}>
          Finish outline
        </Button>
      </CardFooter>
    </Card>
  )
}
