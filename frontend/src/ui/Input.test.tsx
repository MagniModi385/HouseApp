import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { Field } from './Field'
import { Input } from './Input'

resetAfterEachTest()

describe('Input', () => {
  it('passes typing through', () => {
    const onChange = vi.fn()
    render(<Input aria-label="Name" value="" onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Villa' } })
    expect(onChange).toHaveBeenCalled()
  })

  it('shows text before and after the value', () => {
    render(
      <Field label="Rate">
        <Input prefix="₹" suffix="per sq ft" />
      </Field>,
    )
    expect(screen.getByText('₹')).toBeInTheDocument()
    expect(screen.getByText('per sq ft')).toBeInTheDocument()
    expect(screen.getByLabelText('Rate')).toBeInstanceOf(HTMLInputElement)
  })

  it('has room for a button inside the box', () => {
    render(<Input aria-label="Password" type="password" endAdornment={<button type="button">Show</button>} />)
    expect(screen.getByRole('button', { name: 'Show' })).toBeInTheDocument()
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password')
  })

  it('can be marked invalid without a Field', () => {
    render(<Input aria-label="Name" invalid />)
    expect(screen.getByLabelText('Name')).toHaveAttribute('aria-invalid', 'true')
  })

  it('can be disabled', () => {
    render(<Input aria-label="Name" disabled />)
    expect(screen.getByLabelText('Name')).toBeDisabled()
  })
})
