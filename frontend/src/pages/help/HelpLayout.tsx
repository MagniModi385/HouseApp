import { NavLink, Outlet } from 'react-router-dom'

import { cn, Container, useDocumentTitle } from '../../ui'

const TABS = [
  { to: '/help', label: 'Guide', end: true },
  { to: '/help/photos', label: 'Sample photos', end: false },
  { to: '/help/limitations', label: 'Limitations', end: false },
]

/** The frame of the three Read me pages (Guide, Sample photos, Limitations): a short title and links between them. Open to everyone, signed in or not. */
export function HelpLayout() {
  useDocumentTitle('Read me')
  return (
    <Container className="py-6 sm:py-8">
      <nav aria-label="Read me" className="mb-6 flex flex-wrap gap-2 border-b border-line pb-3">
        {TABS.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) =>
              cn(
                'flex min-h-11 items-center rounded-control px-4 text-body font-medium sm:min-h-10',
                isActive ? 'bg-brand-tint text-brand-strong' : 'text-ink-soft hover:bg-canvas hover:text-ink',
              )
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>
      <div className="mx-auto max-w-4xl">
        <Outlet />
      </div>
    </Container>
  )
}
