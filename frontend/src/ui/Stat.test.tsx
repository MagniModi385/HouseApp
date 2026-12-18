import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { Stat } from './Stat'

resetAfterEachTest()

describe('Stat', () => {
  it('shows a label, a number and a hint', () => {
    render(<Stat label="Most likely" value="₹4,52,000" hint="Between ₹4.1L and ₹5L" />)
    expect(screen.getByText('Most likely')).toBeInTheDocument()
    expect(screen.getByText('₹4,52,000')).toHaveClass('tabular-nums')
    expect(screen.getByText('Between ₹4.1L and ₹5L')).toBeInTheDocument()
  })

  it('the hint is optional', () => {
    render(<Stat label="Area" value="1,076 sq ft" size="lg" />)
    expect(screen.getByText('1,076 sq ft')).toHaveClass('text-display')
  })
})
