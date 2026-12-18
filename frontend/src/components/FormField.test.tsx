import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { buttonClass, controlClass } from '../ui'
import { FormField, inputClass, primaryButtonClass, secondaryButtonClass } from './FormField'

resetAfterEachTest()

describe('FormField (kept for screens that have not moved to ui yet)', () => {
  it('still labels a control and shows its hint', () => {
    render(
      <FormField id="x" label="Price" hint="In rupees">
        <input id="x" className={inputClass} />
      </FormField>,
    )
    expect(screen.getByLabelText('Price')).toBeInTheDocument()
    expect(screen.getByText('In rupees')).toBeInTheDocument()
  })

  it('keeps its class strings, now built from the same tokens as the ui components', () => {
    expect(inputClass).toBe(controlClass)
    expect(inputClass).toContain('border-ink-faint')
    expect(primaryButtonClass).toBe(buttonClass({ variant: 'primary', size: 'md' }))
    expect(primaryButtonClass).toContain('bg-brand')
    expect(secondaryButtonClass).toBe(buttonClass({ variant: 'secondary', size: 'sm' }))
    // no leftover colours from the old look
    for (const cls of [inputClass, primaryButtonClass, secondaryButtonClass]) {
      expect(cls).not.toMatch(/slate|blue-7/)
    }
  })
})
