import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { EmptyState } from './EmptyState'

resetAfterEachTest()

describe('EmptyState', () => {
  it('says what is missing and offers the next thing to do', () => {
    render(
      <EmptyState icon={<svg />} title="No photos yet" action={<button type="button">Add a photo</button>}>
        Add one to begin.
      </EmptyState>,
    )
    expect(screen.getByRole('heading', { name: 'No photos yet', level: 2 })).toBeInTheDocument()
    expect(screen.getByText('Add one to begin.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add a photo' })).toBeInTheDocument()
  })

  it('can be the page title', () => {
    render(<EmptyState as="h1" title="Page not found" />)
    expect(screen.getByRole('heading', { name: 'Page not found', level: 1 })).toBeInTheDocument()
  })
})
