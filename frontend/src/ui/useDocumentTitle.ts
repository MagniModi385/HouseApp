import { useEffect } from 'react'

const SUFFIX = 'HouseApp'

/**
 * Sets the browser tab title for the page ("Our house · HouseApp"). `undefined` leaves the title
 * to someone else (a page inside this one that knows better).
 */
export function useDocumentTitle(title: string | undefined): void {
  useEffect(() => {
    if (title === undefined) return
    document.title = title ? `${title} · ${SUFFIX}` : SUFFIX
  }, [title])
}
