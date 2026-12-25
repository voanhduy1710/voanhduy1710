'use client'

import { usePathname } from 'next/navigation'
import { useLayoutEffect } from 'react'
import { HOME_SECTIONS } from '@/lib/sections'
import { visibleEditor } from './editorPane'
import { historyPlace, restoreLastTop, restoreReadingPosition, saveLastTop } from './readingPosition'

/**
 * After an EN <-> VI switch, puts the editor pane back at the reader's place (stored by <LangSwitch>) before the new
 * page is painted; after Back and Forward, at the place where that page was left. Renders nothing.
 */
export function ReadingPositionRestore() {
  const pathname = usePathname()
  useLayoutEffect(() => {
    const { place, back } = historyPlace()
    if (!restoreReadingPosition(HOME_SECTIONS, pathname) && back) restoreLastTop(place)
    // Here and not in an effect after the paint: the first scroll event of the new page must not count for the one before.
    const editor = visibleEditor()
    const onScroll = () => saveLastTop(place)
    editor?.addEventListener('scroll', onScroll, { passive: true })
    return () => editor?.removeEventListener('scroll', onScroll)
  }, [pathname])
  return null
}
