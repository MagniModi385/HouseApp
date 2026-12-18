import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { SegmentedControl } from './SegmentedControl'

resetAfterEachTest()

const options = [
  { value: 'imperial', label: 'Square feet' },
  { value: 'metric', label: 'Square metres' },
  { value: 'other', label: 'Other', disabled: true },
]

describe('SegmentedControl', () => {
  it('is a named group of radio buttons with one on', () => {
    render(<SegmentedControl label="Show areas in" options={options} value="imperial" onChange={() => {}} />)
    const group = screen.getByRole('radiogroup', { name: 'Show areas in' })
    expect(group).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Square feet' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Square metres' })).not.toBeChecked()
  })

  it('reports the choice', () => {
    const onChange = vi.fn()
    render(<SegmentedControl label="Units" options={options} value="imperial" onChange={onChange} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Square metres' }))
    expect(onChange).toHaveBeenCalledWith('metric')
  })

  it('moves the choice when used as a controlled value', () => {
    function Wrapper() {
      const [value, setValue] = useState('imperial')
      return <SegmentedControl label="Units" options={options} value={value} onChange={setValue} />
    }
    render(<Wrapper />)
    fireEvent.click(screen.getByRole('radio', { name: 'Square metres' }))
    expect(screen.getByRole('radio', { name: 'Square metres' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Square feet' })).not.toBeChecked()
  })

  it('cannot choose a disabled option', () => {
    render(<SegmentedControl label="Units" options={options} value="imperial" onChange={() => {}} />)
    expect(screen.getByRole('radio', { name: 'Other' })).toBeDisabled()
  })
})
