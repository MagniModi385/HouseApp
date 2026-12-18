import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { BrandMark } from './BrandMark'
import { Container } from './Container'

resetAfterEachTest()

describe('Container', () => {
  it('centres its content with a maximum width', () => {
    render(<Container>Hello</Container>)
    expect(screen.getByText('Hello')).toHaveClass('mx-auto', 'max-w-[1280px]')
  })

  it('has a wide and a narrow size', () => {
    render(
      <>
        <Container width="wide">Wide</Container>
        <Container width="narrow">Narrow</Container>
      </>,
    )
    expect(screen.getByText('Wide')).toHaveClass('max-w-[1600px]')
    expect(screen.getByText('Narrow')).toHaveClass('max-w-[720px]')
  })

  it('the logo is only decoration', () => {
    const { container } = render(<BrandMark />)
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true')
  })
})
