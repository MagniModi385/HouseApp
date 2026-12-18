import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { mockApi } from '../test/mockApi'
import { useSelectedDesign } from './workspaceContext'

resetAfterEachTest()

const designs = [
  { id: 'v1', project_id: 'p1', name: 'Design 1', copied_from_id: null, assignment_count: 1 },
  { id: 'v2', project_id: 'p1', name: 'Design 2', copied_from_id: null, assignment_count: 0 },
]

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}
  </QueryClientProvider>
)

describe('useSelectedDesign outside the workspace', () => {
  it('uses the first design until another is chosen', async () => {
    mockApi({ 'GET /projects/p1/variants': () => ({ body: designs }) })
    const { result } = renderHook(() => useSelectedDesign('p1'), { wrapper })
    expect(result.current.isPending).toBe(true)
    await waitFor(() => expect(result.current.designId).toBe('v1'))
    expect(result.current.designs).toHaveLength(2)

    act(() => result.current.setDesignId('v2'))
    expect(result.current.design?.name).toBe('Design 2')
    // a design that no longer exists falls back to the first
    act(() => result.current.setDesignId('gone'))
    expect(result.current.designId).toBe('v1')
  })

  it('has no design when there is none', async () => {
    mockApi({ 'GET /projects/p1/variants': () => ({ body: [] }) })
    const { result } = renderHook(() => useSelectedDesign('p1'), { wrapper })
    await waitFor(() => expect(result.current.isPending).toBe(false))
    expect(result.current.design).toBeNull()
    expect(result.current.designId).toBeNull()
  })
})
