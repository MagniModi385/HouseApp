import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import App from './App'

function renderApp(initialPath = '/') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialPath]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('App shell', () => {
  it('renders the home page', () => {
    renderApp()
    expect(
      screen.getByRole('heading', { name: /plan your exterior renovation/i }),
    ).toBeInTheDocument()
  })

  it('renders the not-found page for unknown routes', () => {
    renderApp('/no-such-page')
    expect(screen.getByRole('heading', { name: /page not found/i })).toBeInTheDocument()
  })
})
