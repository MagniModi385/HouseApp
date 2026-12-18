import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

import { useAuthStore } from '../store/authStore'
import { useUiStore } from '../store/uiStore'

/**
 * Call once at the top of a test file: puts the stores, fetch and the DOM back after every
 * test. (Vitest 5 does not allow hooks in the shared setup file.)
 */
export function resetAfterEachTest(): void {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    useAuthStore.setState({ status: 'loading', accessToken: null, user: null })
    useUiStore.setState({ toasts: [] })
  })
}
