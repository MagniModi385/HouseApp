import { marked } from 'marked'
import { useMemo, type MouseEvent } from 'react'
import { useNavigate } from 'react-router-dom'

import { cn } from '../ui'

marked.setOptions({ gfm: true, breaks: false })

/**
 * Shows a Markdown text bundled with the app (our own documents, never anything a person typed).
 * Links to other pages of the app (`/help/photos`) open inside the app without reloading it.
 */
export function Markdown({ text, className }: { text: string; className?: string }) {
  const html = useMemo(() => marked.parse(text, { async: false }) as string, [text])
  const navigate = useNavigate()

  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    const link = (event.target as HTMLElement).closest('a')
    const href = link?.getAttribute('href')
    if (!link || !href || !href.startsWith('/') || event.metaKey || event.ctrlKey || event.shiftKey) return
    event.preventDefault()
    navigate(href)
  }

  return (
    // eslint-disable-next-line react/no-danger -- bundled documents of this app
    <div className={cn('doc', className)} onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />
  )
}
