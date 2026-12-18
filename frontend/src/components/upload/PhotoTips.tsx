import { Camera, Frame, Smartphone, Sun, TreeDeciduous, MoveHorizontal, type LucideIcon } from 'lucide-react'

import { Card, CardHeader } from '../../ui'

const TIPS: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: Sun, title: 'Use daylight', text: 'Take it in the day, with the sun behind you.' },
  {
    icon: MoveHorizontal,
    title: 'Stand straight on',
    text: 'Stand across the road and face the wall squarely, not from a corner.',
  },
  { icon: Frame, title: 'Get the whole house in', text: 'From the roof down to the ground, with a little space around it.' },
  {
    icon: TreeDeciduous,
    title: 'Keep the front clear',
    text: 'Trees, cars and people hide the wall. Move them, or move yourself.',
  },
  { icon: Smartphone, title: 'Hold the phone upright and level', text: 'A tilted photo makes the walls lean.' },
]

/** "What makes a good photo": the advice that decides whether the outline step goes well. */
export function PhotoTips() {
  return (
    <Card as="section" aria-labelledby="photo-tips-title">
      <CardHeader as="h3" id="photo-tips-title" title="What makes a good photo" />
      <ul className="space-y-3 px-4 pt-3 pb-4 sm:px-6">
        {TIPS.map(({ icon: Icon, title, text }) => (
          <li key={title} className="flex gap-3">
            <span
              aria-hidden="true"
              className="flex size-8 shrink-0 items-center justify-center rounded-control bg-brand-tint text-brand"
            >
              <Icon className="size-4" />
            </span>
            <span className="min-w-0 text-small text-ink-soft">
              <span className="block text-body font-medium text-ink">{title}</span>
              {text}
            </span>
          </li>
        ))}
      </ul>
      <p className="flex items-center gap-2 border-t border-line px-4 py-3 text-small text-ink-soft sm:px-6">
        <Camera aria-hidden="true" className="size-4 shrink-0 text-ink-faint" />
        Take one photo of each side: front, left, right and back.
      </p>
    </Card>
  )
}
