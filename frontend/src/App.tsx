import { useEffect } from 'react'
import { Link, Route, Routes } from 'react-router-dom'

import { logout } from './api/auth'
import { refreshSession } from './api/client'
import { RequireAdmin, RequireAuth } from './components/RequireAuth'
import { ToastHost } from './components/ToastHost'
import { DashboardPage } from './pages/DashboardPage'
import { LoginPage } from './pages/LoginPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { ProjectPage } from './pages/ProjectPage'
import { RegisterPage } from './pages/RegisterPage'
import { SettingsPage } from './pages/SettingsPage'
import { useAuthStore } from './store/authStore'

function Header() {
  const user = useAuthStore((state) => state.user)

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
        <Link to="/" className="text-lg font-semibold text-slate-900">
          HouseApp
        </Link>
        {user && (
          <nav className="flex items-center gap-4 text-sm">
            <Link className="text-blue-700 underline" to="/">
              Projects
            </Link>
            {user.is_admin && (
              <Link className="text-blue-700 underline" to="/settings">
                Settings
              </Link>
            )}
            <span className="text-slate-600">{user.name}</span>
            <button
              type="button"
              onClick={() => void logout()}
              className="rounded border border-slate-300 px-2 py-1 text-slate-800 hover:bg-slate-100"
            >
              Sign out
            </button>
          </nav>
        )}
      </div>
    </header>
  )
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
      <Header />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8" data-auth={status}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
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
                  <SettingsPage />
                </RequireAdmin>
              </RequireAuth>
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>

      <ToastHost />
    </div>
  )
}
