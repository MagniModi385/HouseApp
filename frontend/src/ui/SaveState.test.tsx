import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { SaveState } from './SaveState'

resetAfterEachTest()

describe('SaveState', () => {
  it('says each state in words', () => {
    const words = {
      saved: 'All changes saved',
      saving: 'Saving…',
      unsaved: 'Not saved yet',
      stale: 'Needs updating',
      failed: "Couldn't save",
    } as const
    for (const [state, text] of Object.entries(words)) {
      const { unmount } = render(<SaveState state={state as keyof typeof words} />)
      expect(screen.getByText(text)).toHaveAttribute('data-state', state)
      unmount()
    }
  })

  it('can use its own words', () => {
    render(<SaveState state="stale" label="The preview is out of date" />)
    expect(screen.getByText('The preview is out of date')).toBeInTheDocument()
  })

  it('announces changes only when asked to', () => {
    const { rerender } = render(<SaveState state="saved" />)
    expect(screen.getByText('All changes saved')).not.toHaveAttribute('aria-live')
    rerender(<SaveState state="saved" live />)
    expect(screen.getByText('All changes saved')).toHaveAttribute('aria-live', 'polite')
  })
})
