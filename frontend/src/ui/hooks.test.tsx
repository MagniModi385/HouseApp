import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { useDocumentTitle } from './useDocumentTitle'
import { useMediaQuery } from './useMediaQuery'

resetAfterEachTest()

describe('hooks', () => {
  it('useDocumentTitle sets the tab title, and leaves it alone for undefined', () => {
    function Page({ title }: { title: string | undefined }) {
      useDocumentTitle(title)
      return null
    }
    const { rerender } = render(<Page title="Our house" />)
    expect(document.title).toBe('Our house · Rennovate')
    rerender(<Page title={undefined} />)
    expect(document.title).toBe('Our house · Rennovate')
    rerender(<Page title="" />)
    expect(document.title).toBe('Rennovate')
  })

  it('useMediaQuery uses the fallback where the browser cannot answer', () => {
    function Probe({ fallback }: { fallback: boolean }) {
      return <p>{useMediaQuery('(min-width: 1024px)', fallback) ? 'wide' : 'narrow'}</p>
    }
    const { rerender } = render(<Probe fallback />)
    expect(screen.getByText('wide')).toBeInTheDocument()
    rerender(<Probe fallback={false} />)
    expect(screen.getByText('narrow')).toBeInTheDocument()
  })
})
