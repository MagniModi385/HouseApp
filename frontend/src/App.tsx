import { ChevronDown, LogOut, Settings } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { Link, Navigate, Route, Routes, useMatch, useNavigate } from 'react-router-dom'

import { logout } from './api/auth'
import { refreshSession } from './api/client'
import { RequireAdmin, RequireAuth } from './components/RequireAuth'
import { ToastHost } from './components/ToastHost'
import { DashboardPage } from './pages/DashboardPage'
import { LoginPage } from './pages/LoginPage'
import { GuidePage } from './pages/help/GuidePage'
import { HelpLayout } from './pages/help/HelpLayout'
import { LimitationsPage } from './pages/help/LimitationsPage'
import { SamplesPage } from './pages/help/SamplesPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { ProjectPage } from './pages/ProjectPage'
import { RegisterPage } from './pages/RegisterPage'
import { SettingsPage } from './pages/SettingsPage'
import { useAuthStore, type User } from './store/authStore'
import { BrandMark, Container, Menu, useDocumentTitle } from './ui'

function AccountMenu({ user }: { user: User }) {
  const navigate = useNavigate()
  const items = [
    ...(user.is_admin
      ? [{ label: 'Settings', icon: <Settings />, onSelect: () => navigate('/settings') }]
      : []),
    { label: 'Sign out', icon: <LogOut />, onSelect: () => void logout() },
  ]

  return (
    <Menu
      label="Account"
      items={items}
      trigger={(props) => (
        <button
          type="button"
          {...props}
          className="flex min-h-11 items-center gap-2 rounded-control py-1 pr-2 pl-1 text-body font-medium text-ink hover:bg-canvas sm:min-h-10"
        >
          <span
            aria-hidden="true"
            className="inline-flex size-8 items-center justify-center rounded-full bg-brand-tint text-small font-semibold text-brand-strong"
          >
            {user.name.trim().charAt(0).toUpperCase() || '?'}
          </span>
          <span className="max-w-32 truncate max-sm:sr-only sm:max-w-48">{user.name}</span>
          <ChevronDown aria-hidden="true" className="size-4 text-ink-soft max-sm:hidden" />
        </button>
      )}
    />
  )
}

function TopBar() {
  const user = useAuthStore((state) => state.user)
  // The project workspace uses more of a wide screen, so the bar lines up with it.
  const inProject = useMatch('/projects/:projectId')

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-surface">
      <Container width={inProject ? 'wide' : 'default'} className="flex h-14 items-center gap-2 sm:gap-6">
        <Link
          to="/"
          className="flex items-center gap-2 rounded-control text-heading font-semibold text-ink"
        >
          <BrandMark />
          <span>HouseApp</span>
        </Link>
        <nav aria-label="Main" className="flex items-center">
          {user && (
            <Link
              to="/"
              className="flex min-h-11 items-center rounded-control px-3 text-body font-medium text-ink-soft hover:bg-canvas hover:text-ink sm:min-h-10"
            >
              Projects
            </Link>
          )}
          <Link
            to="/help"
            className="flex min-h-11 items-center rounded-control px-3 text-body font-medium text-ink-soft hover:bg-canvas hover:text-ink sm:min-h-10"
          >
            Read me
          </Link>
        </nav>
        <div className="ml-auto">{user && <AccountMenu user={user} />}</div>
      </Container>
    </header>
  )
}

/** Gives the simple pages a width, padding and a browser tab title. */
function Page({ title, children }: { title: string; children: ReactNode }) {
  useDocumentTitle(title)
  return <Container className="py-6 sm:py-8">{children}</Container>
}

export default function App() {
  const status = useAuthStore((state) => state.status)

  // Pick up an existing sign-in (the refresh cookie) when the page opens.
  useEffect(() => {
    if (useAuthStore.getState().status === 'loading') {
      void refreshSession()
    }
  }, [])

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        onClick={(event) => {
          event.preventDefault()
          document.getElementById('main')?.focus()
        }}
        className="sr-only rounded-control bg-brand px-4 py-2 font-medium text-white focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70]"
      >
        Skip to the main content
      </a>
      <TopBar />

      <main id="main" tabIndex={-1} className="flex-1 outline-none" data-auth={status}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/readme" element={<Navigate to="/help" replace />} />
          <Route path="/help" element={<HelpLayout />}>
            <Route index element={<GuidePage />} />
            <Route path="photos" element={<SamplesPage />} />
            <Route path="limitations" element={<LimitationsPage />} />
          </Route>
          <Route
            path="/"
            element={
              <RequireAuth>
                <DashboardPage />
              </RequireAuth>
            }
          />
          <Route
            path="/projects/:projectId"
            element={
              <RequireAuth>
                <ProjectPage />
              </RequireAuth>
            }
          />
          <Route
            path="/settings"
            element={
              <RequireAuth>
                <RequireAdmin>
                  <Page title="Settings">
                    <SettingsPage />
                  </Page>
                </RequireAdmin>
              </RequireAuth>
            }
          />
          <Route
            path="*"
            element={
              <Page title="Page not found">
                <NotFoundPage />
              </Page>
            }
          />
        </Routes>
      </main>

      <ToastHost />
    </div>
  )
}
