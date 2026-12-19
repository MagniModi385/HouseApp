import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { BRAND } from '../../brand'
import { resetAfterEachTest } from '../../test/hooks'
import { mockApi } from '../../test/mockApi'
import { renderApp } from '../../test/renderApp'

resetAfterEachTest()

const noSession = { status: 401, body: { error_code: 'NOT_AUTHENTICATED', message: 'sign in' } }

async function renderLanding() {
  mockApi({ 'POST /auth/refresh': () => noSession })
  renderApp('/')
  await screen.findByRole('heading', { level: 1 })
}

const section = (name: string) => screen.getByRole('heading', { name }).closest('section') as HTMLElement

describe('Landing page', () => {
  it('opens with the product name, the promise and the two ways in', async () => {
    await renderLanding()

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'See your house renovated, with the quantities and the cost, before you spend a rupee.',
    )
    const hero = screen.getByRole('region', { name: BRAND })
    expect(hero).toHaveTextContent(BRAND)
    expect(within(hero).getByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/register')
    expect(within(hero).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
    expect(within(hero).getByRole('link', { name: 'Try the sample photos' })).toHaveAttribute('href', '/help/photos')
    expect(within(hero).getByRole('link', { name: 'Watch the walkthrough' })).toHaveAttribute('href', '/help')
  })

  it('lists the three problems it solves', async () => {
    await renderLanding()

    const problems = section('The three problems it solves')
    expect(within(problems).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'You cannot picture it',
      'You are not sure which material',
      'The cost is a guess',
    ])
    expect(problems).toHaveTextContent('a low and a high figure')
  })

  it('explains the six steps in order', async () => {
    await renderLanding()

    const steps = within(screen.getByRole('list', { name: 'How it works' })).getAllByRole('listitem')
    expect(steps).toHaveLength(6)
    expect(steps[0]).toHaveTextContent('1. Upload a photo')
    expect(steps[1]).toHaveTextContent('2. Find and outline the parts')
    expect(steps[2]).toHaveTextContent('3. Measure')
    expect(steps[3]).toHaveTextContent('4. Choose materials')
    expect(steps[4]).toHaveTextContent('5. Preview')
    expect(steps[5]).toHaveTextContent('6. Estimate and report')
  })

  it('shows three real sample photos with captions, described and loaded lazily', async () => {
    await renderLanding()

    const strip = section('Works with real photos')
    const images = within(strip).getAllByRole('img')
    expect(images.map((img) => img.getAttribute('src'))).toEqual([
      '/samples/01-gokarna-two-storey.jpg',
      '/samples/03-kalpakanchery-two-storey.jpg',
      '/samples/04-malappuram-stone-house.jpg',
    ])
    for (const img of images) {
      expect(img.getAttribute('alt')).toBeTruthy()
      expect(img).toHaveAttribute('loading', 'lazy')
    }
    expect(strip).toHaveTextContent('Two-storey house, straight on (Gokarna)')
    expect(strip).toHaveTextContent('Stone house with arches (Malappuram)')
    expect(within(strip).getByRole('link', { name: 'See all six sample photos' })).toHaveAttribute('href', '/help/photos')
  })

  it('says who it is for', async () => {
    await renderLanding()

    const who = section('Who it is for')
    expect(within(who).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Homeowners',
      'Contractors and architects',
      'Builders and real-estate consultants',
      'Material suppliers',
    ])
  })

  it('ends with the reminder that estimates are advisory, and the limitations and guide links', async () => {
    await renderLanding()

    expect(screen.getByText('Estimates are advisory, not quotations.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Read the limitations' })).toHaveAttribute('href', '/help/limitations')
    expect(screen.getByRole('link', { name: 'Read the guide' })).toHaveAttribute('href', '/help')
  })

  it('keeps the top bar, with the product name and the Read me link', async () => {
    await renderLanding()

    const nav = screen.getByRole('banner')
    expect(within(nav).getByText(BRAND)).toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: 'Read me' })).toHaveAttribute('href', '/help')
  })
})
