import { Check, TriangleAlert, Info } from 'lucide-react'

import type { Verdict } from '../../api/guidance'
import { verdictLabel, verdictTone } from '../../lib/guidance'
import { Badge } from '../../ui'

const ICONS = {
  good: <Check aria-hidden="true" />,
  ok: <Info aria-hidden="true" />,
  caution: <TriangleAlert aria-hidden="true" />,
}

/** "Good choice", "Fine, with care" or "Think twice": green, amber, red, always with its words and an icon. */
export function VerdictBadge({ verdict, label, className }: { verdict: Verdict; label?: string; className?: string }) {
  return (
    <Badge tone={verdictTone(verdict)} icon={ICONS[verdict]} className={className}>
      {verdictLabel(verdict, label)}
    </Badge>
  )
}
