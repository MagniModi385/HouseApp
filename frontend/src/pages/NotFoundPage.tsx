import { Link } from 'react-router-dom'

export function NotFoundPage() {
  return (
    <section className="space-y-3">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="text-slate-600">That address does not exist.</p>
      <Link className="text-blue-700 underline" to="/">
        Go to the home page
      </Link>
    </section>
  )
}
