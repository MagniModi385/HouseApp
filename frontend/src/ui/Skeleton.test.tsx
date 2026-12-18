import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { Skeleton } from './Skeleton'
import { Spinner } from './Spinner'

resetAfterEachTest()

describe('Skeleton and Spinner', () => {
  it('a skeleton is only decoration and takes the size it is given', () => {
    render(<Skeleton className="h-8 w-40" />)
    const skeleton = screen.getByTestId('skeleton')
    expect(skeleton).toHaveAttribute('aria-hidden', 'true')
    expect(skeleton).toHaveClass('h-8', 'w-40')
  })

  it('a spinner is silent unless it has a label', () => {
    const { container, rerender } = render(<Spinner />)
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.queryByRole('status')).toBeNull()
    rerender(<Spinner label="Loading the photo" />)
    expect(screen.getByRole('status')).toHaveTextContent('Loading the photo')
  })
})
