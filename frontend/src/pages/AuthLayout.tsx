import type { ReactNode } from 'react'

import { BrandMark, Card, CardBody, Container, useDocumentTitle } from '../ui'

interface AuthLayoutProps {
  title: string
  subtitle: string
  children: ReactNode
  /** The line under the card, for example a link to the other page. */
  footer: ReactNode
}

/** A centred card on the page background, for signing in and creating an account. */
export function AuthLayout({ title, subtitle, children, footer }: AuthLayoutProps) {
  useDocumentTitle(title)
  return (
    <Container className="py-8 sm:py-14">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center">
          <BrandMark large className="mb-4" />
          <h1 className="text-display text-ink">{title}</h1>
          <p className="mt-1 text-body text-ink-soft">{subtitle}</p>
        </div>
        <Card>
          <CardBody>{children}</CardBody>
        </Card>
        <p className="mt-5 text-center text-body text-ink-soft">{footer}</p>
      </div>
    </Container>
  )
}
