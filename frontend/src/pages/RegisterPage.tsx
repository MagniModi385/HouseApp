import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'

import { register } from '../api/auth'
import { FormField, inputClass, primaryButtonClass } from '../components/FormField'
import { getErrorCopy } from '../i18n/errors'
import { errorCode } from '../lib/apiError'
import { useAuthStore } from '../store/authStore'

export function RegisterPage() {
  const status = useAuthStore((state) => state.status)
  const navigate = useNavigate()
  const [name, setName] = useState('')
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
    <section className="mx-auto max-w-sm space-y-4">
      <h1 className="text-2xl font-semibold">Create your account</h1>
      <form onSubmit={onSubmit} className="space-y-4">
        <FormField id="name" label="Your name">
          <input
            id="name"
            autoComplete="name"
            required
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
          />
        </FormField>
        <FormField id="email" label="E-mail">
          <input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
          />
        </FormField>
        <FormField id="password" label="Password" hint="At least 8 characters.">
          <input
            id="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={128}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
          />
        </FormField>
        {copy && (
          <p role="alert" className="text-sm text-red-700">
            {copy.message} {copy.fix}
          </p>
        )}
        <button type="submit" disabled={busy} className={primaryButtonClass}>
          {busy ? 'Creating…' : 'Create account'}
        </button>
      </form>
      <p className="text-sm text-slate-700">
        Already have an account?{' '}
        <Link className="text-blue-700 underline" to="/login">
          Sign in
        </Link>
      </p>
    </section>
  )
}
