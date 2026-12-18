import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { Checkbox } from './Checkbox'
import { Switch } from './Switch'

resetAfterEachTest()

describe('Checkbox', () => {
  it('is named by its label and toggles', () => {
    const onChange = vi.fn()
    render(<Checkbox label="I know the width" onChange={onChange} />)
    const box = screen.getByRole('checkbox', { name: 'I know the width' })
    fireEvent.click(box)
    expect(onChange).toHaveBeenCalled()
    expect(box).toBeChecked()
  })

  it('shows a description under the label', () => {
    render(<Checkbox label="Both sides" description="Paint the inside too" />)
    expect(screen.getByText('Paint the inside too')).toBeInTheDocument()
  })

  it('can be disabled', () => {
    render(<Checkbox label="Locked" disabled />)
    expect(screen.getByRole('checkbox', { name: 'Locked' })).toBeDisabled()
  })
})

describe('Switch', () => {
  it('is a switch that reports its new state', () => {
    const onCheckedChange = vi.fn()
    render(<Switch label="AI features" description="Turn the helpers on" onCheckedChange={onCheckedChange} />)
    const toggle = screen.getByRole('switch', { name: 'AI features' })
    expect(toggle).not.toBeChecked()
    fireEvent.click(toggle)
    expect(onCheckedChange).toHaveBeenCalledWith(true)
    expect(toggle).toBeChecked()
    expect(screen.getByText('Turn the helpers on')).toBeInTheDocument()
  })

  it('can start on, and can be switched off by clicking its label', () => {
    const onCheckedChange = vi.fn()
    render(<Switch label="Refuse other buildings" defaultChecked onCheckedChange={onCheckedChange} />)
    fireEvent.click(screen.getByText('Refuse other buildings'))
    expect(onCheckedChange).toHaveBeenCalledWith(false)
  })

  it('can be disabled', () => {
    render(<Switch label="Off limits" disabled />)
    expect(screen.getByRole('switch', { name: 'Off limits' })).toBeDisabled()
  })
})
