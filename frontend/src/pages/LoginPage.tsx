import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'

import { login } from '../api/auth'
import { getErrorCopy } from '../i18n/errors'
import { errorCode } from '../lib/apiError'
import { useAuthStore } from '../store/authStore'
import { Button, Field, Input, Notice } from '../ui'
import { AuthLayout } from './AuthLayout'
import { PasswordInput } from './PasswordInput'

export function LoginPage() {
  const status = useAuthStore((state) => state.status)
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? '/'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (status === 'signedIn') return <Navigate to="/" replace />

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await login(email, password)
      navigate(from, { replace: true })
    } catch (err) {
      setError(errorCode(err))
    } finally {
      setBusy(false)
    }
  }

  const copy = error ? getErrorCopy(error) : null

  return (
    <AuthLayout
      title="Sign in"
      subtitle="Welcome back. Pick up your house projects where you left them."
      footer={
        <>
          New here?{' '}
          <Link className="font-medium text-brand underline underline-offset-2" to="/register">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="E-mail">
          <Input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="Password">
          <PasswordInput
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        {copy && (
          <Notice tone="bad" role="alert">
            {copy.message} {copy.fix}
          </Notice>
        )}
        <Button type="submit" variant="primary" size="lg" fullWidth loading={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
    </AuthLayout>
  )
}
