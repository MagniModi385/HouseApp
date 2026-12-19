import { LockKeyhole } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'

import { useAuthStore } from '../store/authStore'
import { buttonClass, Container, EmptyState, Skeleton, useDocumentTitle } from '../ui'

/** Shown while the page works out whether the person is already signed in. */
export function AuthLoading() {
  return (
    <Container>
      <div role="status" aria-label="Loading" className="space-y-4 py-8">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-32 w-full" />
      </div>
    </Container>
  )
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const status = useAuthStore((state) => state.status)
  const location = useLocation()

  if (status === 'loading') return <AuthLoading />
  if (status === 'signedOut') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }
  return <>{children}</>
}

export function RequireAdmin({ children }: { children: ReactNode }) {
  const user = useAuthStore((state) => state.user)
  useDocumentTitle(user?.is_admin ? undefined : 'Administrators only')
  if (!user?.is_admin) {
    return (
      <Container width="narrow" className="py-10">
        <EmptyState
          as="h1"
          icon={<LockKeyhole />}
          title="Administrators only"
          action={
            <Link to="/" className={buttonClass({ variant: 'primary' })}>
              Back to your projects
            </Link>
          }
        >
          Your account can't open this page. Settings are for administrators: ask whoever runs this app to make your
          account one.
        </EmptyState>
      </Container>
    )
  }
  return <>{children}</>
}
