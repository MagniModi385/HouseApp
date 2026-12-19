import { AuthLoading } from '../components/RequireAuth'
import { useAuthStore } from '../store/authStore'
import { DashboardPage } from './DashboardPage'
import { LandingPage } from './home/LandingPage'

/** "/": the landing page for a visitor who is signed out, the person's own home once signed in. */
export function HomePage() {
  const status = useAuthStore((state) => state.status)
  if (status === 'loading') return <AuthLoading />
  return status === 'signedIn' ? <DashboardPage /> : <LandingPage />
}
