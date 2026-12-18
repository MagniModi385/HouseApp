import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { Select } from './Select'
import { Textarea } from './Textarea'

resetAfterEachTest()

describe('Select and Textarea', () => {
  it('a select reports the chosen option', () => {
    const onChange = vi.fn()
    render(
      <Select aria-label="Storeys" value="1" onChange={onChange}>
        <option value="1">1</option>
        <option value="2">2</option>
      </Select>,
    )
    fireEvent.change(screen.getByLabelText('Storeys'), { target: { value: '2' } })
    expect(onChange).toHaveBeenCalled()
  })

  it('a textarea takes several lines of text', () => {
    render(<Textarea aria-label="Notes" defaultValue={'one\ntwo'} rows={3} />)
    const box = screen.getByLabelText('Notes')
    expect(box).toHaveValue('one\ntwo')
    expect(box).toHaveAttribute('rows', '3')
  })

  it('both can be marked invalid', () => {
    render(
      <>
        <Select aria-label="A" invalid>
          <option>x</option>
        </Select>
        <Textarea aria-label="B" invalid />
      </>,
    )
    expect(screen.getByLabelText('A')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('B')).toHaveAttribute('aria-invalid', 'true')
  })
})
