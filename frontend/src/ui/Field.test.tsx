import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { Field } from './Field'
import { Input } from './Input'
import { Select } from './Select'
import { Textarea } from './Textarea'

resetAfterEachTest()

describe('Field', () => {
  it('names the control with its label', () => {
    render(
      <Field label="Project name">
        <Input />
      </Field>,
    )
    expect(screen.getByLabelText('Project name')).toBeInTheDocument()
  })

  it('links the hint and the error to the control', () => {
    render(
      <Field label="Contingency" hint="A buffer." error="Enter a number from 0 to 50.">
        <Input />
      </Field>,
    )
    const input = screen.getByLabelText('Contingency')
    expect(input).toHaveAccessibleDescription('A buffer. Enter a number from 0 to 50.')
    expect(input).toHaveAttribute('aria-invalid', 'true')
  })

  it('is not invalid without an error', () => {
    render(
      <Field label="Name">
        <Input />
      </Field>,
    )
    expect(screen.getByLabelText('Name')).not.toHaveAttribute('aria-invalid')
  })

  it('says when a field is optional, and can hide the label visually', () => {
    render(
      <Field label="Notes" optional hideLabel>
        <Textarea />
      </Field>,
    )
    expect(screen.getByLabelText(/Notes/)).toBeInTheDocument()
    expect(screen.getByText(/Notes/)).toHaveClass('sr-only')
    expect(screen.getByText('(optional)')).toBeInTheDocument()
  })

  it('works with a select too', () => {
    render(
      <Field label="Storeys">
        <Select defaultValue="2">
          <option value="1">1</option>
          <option value="2">2</option>
        </Select>
      </Field>,
    )
    expect(screen.getByLabelText('Storeys')).toHaveValue('2')
  })

  it('two fields do not share an id', () => {
    render(
      <>
        <Field label="One">
          <Input />
        </Field>
        <Field label="Two">
          <Input />
        </Field>
      </>,
    )
    expect(screen.getByLabelText('One').id).not.toBe(screen.getByLabelText('Two').id)
  })
})
