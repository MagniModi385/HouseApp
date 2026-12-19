import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'

import { register } from '../api/auth'
import { getErrorCopy } from '../i18n/errors'
import { errorCode } from '../lib/apiError'
import { useAuthStore } from '../store/authStore'
import { Button, Field, Input, Notice } from '../ui'
import { AuthLayout } from './AuthLayout'
import { PasswordInput } from './PasswordInput'

export function RegisterPage() {
  const status = useAuthStore((state) => state.status)
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  // shown once something is typed in the second box, and again if the form is sent with a difference
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (status === 'signedIn') return <Navigate to="/" replace />

  const mismatch = (tried || confirm !== '') && confirm !== password

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setTried(true)
    if (confirm !== password) return // the message under the second box says what to fix
    setBusy(true)
    setError(null)
    try {
      await register(email, password, name)
      navigate('/', { replace: true })
    } catch (err) {
      setError(errorCode(err))
    } finally {
      setBusy(false)
    }
  }

  const copy = error ? getErrorCopy(error) : null

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Plan the paint, tiles and cost of your house, from a photo."
      footer={
        <>
          Already have an account?{' '}
          <Link className="font-medium text-brand underline underline-offset-2" to="/login">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Your name">
          <Input
            autoComplete="name"
            required
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label="E-mail">
          <Input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="Password" hint="At least 8 characters.">
          <PasswordInput
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={128}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <Field label="Confirm password" error={mismatch ? 'The two passwords are not the same.' : undefined}>
          <PasswordInput
            autoComplete="new-password"
            required
            maxLength={128}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </Field>
        {copy && (
          <Notice tone="bad" role="alert">
            {copy.message} {copy.fix}
          </Notice>
        )}
        <Button type="submit" variant="primary" size="lg" fullWidth loading={busy}>
          {busy ? 'Creating…' : 'Create account'}
        </Button>
      </form>
    </AuthLayout>
  )
}
