import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'

import { useAuthStore } from '../store/authStore'

export function RequireAuth({ children }: { children: ReactNode }) {
  const status = useAuthStore((state) => state.status)
  const location = useLocation()

  if (status === 'loading') {
    return <p className="text-slate-600">Loading…</p>
  }
  if (status === 'signedOut') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }
  return <>{children}</>
}

export function RequireAdmin({ children }: { children: ReactNode }) {
  const user = useAuthStore((state) => state.user)
  if (!user?.is_admin) {
    return (
      <section className="space-y-2">
        <h1 className="text-2xl font-semibold">Administrators only</h1>
        <p className="text-slate-600">Your account can't open this page.</p>
      </section>
    )
  }
  return <>{children}</>
}
