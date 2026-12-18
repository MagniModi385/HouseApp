import { SearchX } from 'lucide-react'
import { Link } from 'react-router-dom'

import { buttonClass, EmptyState } from '../ui'

export function NotFoundPage() {
  return (
    <EmptyState
      as="h1"
      icon={<SearchX />}
      title="Page not found"
      action={
        <Link className={buttonClass({ variant: 'primary' })} to="/">
          Go to your projects
        </Link>
      }
    >
      That address does not exist.
    </EmptyState>
  )
}
