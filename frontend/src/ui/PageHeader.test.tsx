import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { PageHeader } from './PageHeader'

resetAfterEachTest()

describe('PageHeader', () => {
  it('has the page title as the one level 1 heading, with a description and actions', () => {
    render(
      <MemoryRouter>
        <PageHeader title="Your projects" description="Welcome back." actions={<button type="button">New project</button>} />
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { name: 'Your projects', level: 1 })).toBeInTheDocument()
    expect(screen.getByText('Welcome back.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New project' })).toBeInTheDocument()
  })

  it('shows the way back as breadcrumbs and marks the current page', () => {
    render(
      <MemoryRouter>
        <PageHeader title="Settings" breadcrumbs={[{ label: 'Projects', to: '/' }, { label: 'Settings' }]} />
      </MemoryRouter>,
    )
    const nav = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(within(nav).getByRole('link', { name: 'Projects' })).toHaveAttribute('href', '/')
    expect(within(nav).getByText('Settings')).toHaveAttribute('aria-current', 'page')
  })
})
