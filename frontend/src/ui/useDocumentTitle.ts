import { useEffect } from 'react'

import { BRAND } from '../brand'

const SUFFIX = BRAND

/**
 * Sets the browser tab title for the page ("Our house · Rennovate"). `undefined` leaves the title
 * to someone else (a page inside this one that knows better).
 */
export function useDocumentTitle(title: string | undefined): void {
  useEffect(() => {
    if (title === undefined) return
    document.title = title ? `${title} · ${SUFFIX}` : SUFFIX
  }, [title])
}
