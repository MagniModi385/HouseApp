import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { Swatch } from './Swatch'

resetAfterEachTest()

describe('Swatch', () => {
  it('shows the colour, and is named when it has a label', () => {
    render(<Swatch hex="#B65C3A" label="Terracotta" />)
    const swatch = screen.getByRole('img', { name: 'Terracotta' })
    expect(swatch).toHaveStyle({ backgroundColor: '#B65C3A' })
  })

  it('is hidden from screen readers without a label', () => {
    const { container } = render(<Swatch hex="#ffffff" />)
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true')
    expect(screen.queryByRole('img')).toBeNull()
  })
})
