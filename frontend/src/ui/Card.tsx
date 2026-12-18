import type { HTMLAttributes, ReactNode } from 'react'

import { cn } from './cn'

interface CardProps extends HTMLAttributes<HTMLElement> {
  /** The element to render. Use `section` only when the card should be a landmark (it needs a name). */
  as?: 'div' | 'section' | 'article' | 'li'
}

export function Card({ as: Tag = 'div', className, ...rest }: CardProps) {
  return (
    <Tag
      className={cn('rounded-card border border-line bg-surface text-ink', className)}
      {...rest}
    />
  )
}

interface CardHeaderProps {
  title: ReactNode
  description?: ReactNode
  /** A button or menu on the right. */
  action?: ReactNode
  as?: 'h2' | 'h3' | 'h4'
  id?: string
  className?: string
}

export function CardHeader({ title, description, action, as: Heading = 'h2', id, className }: CardHeaderProps) {
  return (
    <div className={cn('flex items-start justify-between gap-3 px-4 pt-4 sm:px-6 sm:pt-5', className)}>
      <div className="min-w-0">
        <Heading id={id} className="text-heading text-ink">
          {title}
        </Heading>
        {description && <p className="mt-0.5 text-small text-ink-soft">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}

export function CardBody({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-4 py-4 sm:px-6 sm:py-5', className)} {...rest} />
}

export function CardFooter({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-end gap-2 border-t border-line px-4 py-3 sm:px-6',
        className,
      )}
      {...rest}
    />
  )
}
