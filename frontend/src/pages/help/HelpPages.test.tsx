import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { SAMPLES } from '../../content/samples'
import { resetAfterEachTest } from '../../test/hooks'
import { mockApi } from '../../test/mockApi'
import { renderApp } from '../../test/renderApp'

resetAfterEachTest()

describe('Read me pages', () => {
  it('open without signing in, and the top bar says Read me', async () => {
    mockApi({})
    renderApp('/help')
    expect(await screen.findByRole('heading', { name: 'Watch the walkthrough' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Read me' })).toBeInTheDocument()
    const tabs = within(screen.getByRole('navigation', { name: 'Read me' }))
    expect(tabs.getByRole('link', { name: 'Guide' })).toHaveAttribute('aria-current', 'page')
    expect(tabs.getByRole('link', { name: 'Sample photos' })).toBeInTheDocument()
    expect(tabs.getByRole('link', { name: 'Limitations' })).toBeInTheDocument()
  })

  it('shows the walkthrough video from the server, and says so when the file is not there', async () => {
    mockApi({})
    const { container } = renderApp('/help')
    await screen.findByRole('heading', { name: 'Watch the walkthrough' })
    const source = container.querySelector('video source')
    expect(source).toHaveAttribute('src', '/media/walkthrough.mp4')
    expect(screen.getByRole('link', { name: 'Download the video' })).toHaveAttribute('href', '/media/walkthrough.mp4')
    fireEvent.error(container.querySelector('video')!)
    expect(await screen.findByText('The video is not on this server.')).toBeInTheDocument()
  })

  it('renders the guide text as a document', async () => {
    mockApi({})
    renderApp('/help')
    expect(await screen.findByRole('heading', { level: 1, name: /Guide: test the whole flow/ })).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThan(3)
  })

  it('lists the six sample photos with a download link each, and their credit', async () => {
    mockApi({})
    renderApp('/help/photos')
    expect(await screen.findByRole('heading', { level: 1, name: 'Sample photos' })).toBeInTheDocument()
    expect(SAMPLES).toHaveLength(6)
    const downloads = screen.getAllByRole('link', { name: /^Download$/ })
    expect(downloads).toHaveLength(6)
    for (const [i, photo] of SAMPLES.entries()) {
      expect(downloads[i]).toHaveAttribute('href', `/samples/${photo.file}`)
      expect(downloads[i]).toHaveAttribute('download', photo.file)
      expect(screen.getByAltText(photo.title)).toHaveAttribute('src', `/samples/${photo.file}`)
    }
    expect(screen.getAllByText(/CC BY-SA|Public domain/).length).toBeGreaterThanOrEqual(6)
  })

  it('has a limitations page that names the models', async () => {
    mockApi({})
    renderApp('/help/limitations')
    expect(await screen.findByRole('heading', { level: 1, name: 'Limitations' })).toBeInTheDocument()
    for (const name of ['OWLv2', 'Grounding DINO', 'Mask2Former', 'SAM 2.1 Tiny', 'Qwen']) {
      expect(screen.getAllByText(new RegExp(name)).length).toBeGreaterThan(0)
    }
  })

  it('moves between the help pages without leaving the app', async () => {
    mockApi({})
    renderApp('/help')
    const tabs = within(await screen.findByRole('navigation', { name: 'Read me' }))
    fireEvent.click(tabs.getByRole('link', { name: 'Limitations' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Limitations' })).toBeInTheDocument()
    fireEvent.click(tabs.getByRole('link', { name: 'Sample photos' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Sample photos' })).toBeInTheDocument()
  })
})
