import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { Tabs } from './Tabs'

resetAfterEachTest()

function Demo() {
  const [value, setValue] = useState('walls')
  return (
    <Tabs
      label="Measure"
      value={value}
      onChange={setValue}
      items={[
        { value: 'walls', label: 'Walls', content: <p>The walls</p> },
        { value: 'scale', label: 'Scale', content: <p>The scale</p> },
        { value: 'sides', label: 'Sides', content: <p>The sides</p>, disabled: true },
        { value: 'results', label: 'Results', content: <p>The results</p> },
      ]}
    />
  )
}

describe('Tabs', () => {
  it('shows the selected tab and its panel, linked together', () => {
    render(<Demo />)
    expect(screen.getByRole('tablist', { name: 'Measure' })).toBeInTheDocument()
    const tab = screen.getByRole('tab', { name: 'Walls' })
    expect(tab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tabpanel', { name: 'Walls' })).toHaveTextContent('The walls')
    expect(screen.getByRole('tab', { name: 'Scale' })).toHaveAttribute('aria-selected', 'false')
  })

  it('opens another tab on click', () => {
    render(<Demo />)
    fireEvent.click(screen.getByRole('tab', { name: 'Scale' }))
    expect(screen.getByRole('tabpanel')).toHaveTextContent('The scale')
  })

  it('moves with the arrow keys, skipping a disabled tab, and wraps round', () => {
    render(<Demo />)
    const walls = screen.getByRole('tab', { name: 'Walls' })
    walls.focus()
    fireEvent.keyDown(walls, { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'Scale' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Scale' }), { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'Results' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Results' }), { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'Walls' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Walls' }), { key: 'End' })
    expect(screen.getByRole('tab', { name: 'Results' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Results' }), { key: 'Home' })
    expect(screen.getByRole('tab', { name: 'Walls' })).toHaveFocus()
  })

  it('only the selected tab can be reached with Tab', () => {
    render(<Demo />)
    expect(screen.getByRole('tab', { name: 'Walls' })).toHaveAttribute('tabindex', '0')
    expect(screen.getByRole('tab', { name: 'Scale' })).toHaveAttribute('tabindex', '-1')
  })
})
