import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { Card, CardBody, CardFooter, CardHeader } from './Card'

resetAfterEachTest()

describe('Card', () => {
  it('has a header with a title, a description and an action, a body and a footer', () => {
    render(
      <Card>
        <CardHeader title="Building" description="The basics" action={<button type="button">Edit</button>} />
        <CardBody>Body text</CardBody>
        <CardFooter>
          <button type="button">Save</button>
        </CardFooter>
      </Card>,
    )
    expect(screen.getByRole('heading', { name: 'Building', level: 2 })).toBeInTheDocument()
    expect(screen.getByText('The basics')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument()
    expect(screen.getByText('Body text')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
  })

  it('can use another heading level and element', () => {
    render(
      <Card as="section" aria-labelledby="t">
        <CardHeader id="t" as="h3" title="Costs" />
      </Card>,
    )
    expect(screen.getByRole('heading', { name: 'Costs', level: 3 })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Costs' })).toBeInTheDocument()
  })
})
