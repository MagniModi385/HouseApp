import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { Badge } from './Badge'

resetAfterEachTest()

describe('Badge', () => {
  it('shows its words', () => {
    render(<Badge>Looks good</Badge>)
    expect(screen.getByText('Looks good')).toBeInTheDocument()
  })

  it('has a tone for each meaning', () => {
    const tones = { neutral: 'bg-line', brand: 'bg-brand-tint', ok: 'bg-ok-tint', warn: 'bg-warn-tint', bad: 'bg-bad-tint' } as const
    for (const [tone, cls] of Object.entries(tones)) {
      const { unmount } = render(<Badge tone={tone as keyof typeof tones}>{tone}</Badge>)
      expect(screen.getByText(tone)).toHaveClass(cls)
      unmount()
    }
  })

  it('can carry an icon', () => {
    render(<Badge icon={<svg data-testid="i" />}>Done</Badge>)
    expect(screen.getByTestId('i')).toBeInTheDocument()
  })
})
