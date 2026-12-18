import { Info } from 'lucide-react'

import { LABELS, labelInfo } from '../../lib/geometry'
import { Card, CardBody, Field, Select, Swatch } from '../../ui'
import type { Tool } from '../PhotoCanvas'

interface PartCardProps {
  label: string
  onLabel: (label: string) => void
  tool: Tool
  /** Whether the segmentation service is there. */
  assistAvailable: boolean
}

/** First thing on the outline panel: what are you about to outline? */
export function PartCard({ label, onLabel, tool, assistAvailable }: PartCardProps) {
  const info = labelInfo(label)
  const idle = tool !== 'draw' && tool !== 'assist'
  return (
    <Card as="section" aria-label="What to outline">
      <CardBody className="space-y-3 sm:py-4">
        <Field label="Part to outline" hint={info.help}>
          <div className="flex items-center gap-3">
            <Swatch hex={info.color} size="lg" />
            <Select value={label} onChange={(e) => onLabel(e.target.value)} wrapperClassName="min-w-0 flex-1">
              {LABELS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
          </div>
        </Field>

        {idle && !assistAvailable && (
          <p className="flex items-start gap-2 text-small text-ink-soft">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            Outline with help is not available right now. Draw the parts by hand.
          </p>
        )}
        {idle && assistAvailable && info.kind !== 'polygon' && (
          <p className="flex items-start gap-2 text-small text-ink-soft">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            Railings and roof edges are drawn by hand.
          </p>
        )}

        {idle && (
          <ol className="list-decimal space-y-1 pl-5 text-small text-ink-soft marker:text-ink-faint">
            <li>Choose the part above.</li>
            <li>
              Press <strong className="font-medium text-ink">Draw</strong> and click around it
              {assistAvailable && info.kind === 'polygon' && (
                <>
                  , or press <strong className="font-medium text-ink">Outline with help</strong> and click on it
                </>
              )}
              .
            </li>
            <li>Check the outline, then press Save.</li>
          </ol>
        )}
      </CardBody>
    </Card>
  )
}
