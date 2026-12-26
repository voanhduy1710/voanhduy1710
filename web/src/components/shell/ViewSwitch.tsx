'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { preloadDesk } from '@/components/desk/loadDesk'
import { LANGS } from '@/lib/content/types'
import { isEmbedded } from '@/lib/desk/embed'
import { openDesk, webglWorks } from '@/lib/desk/view'
import { whenIdle } from './preloadBrowser'

/**
 * "3D": opens the night desk over the home page (components/desk/DeskGate.tsx). On the home page only, and only in a browser that
 * can draw it, which is tried when the page has nothing else to do. The pointer or the focus on it fetches the desk ahead of the click.
 */
export function ViewSwitch({ label }: { label: string }) {
  const path = usePathname().replace(/\/$/, '')
  const lang = LANGS.find((l) => path === `/${l}`)
  const [works, setWorks] = useState(false)

  useEffect(() => {
    if (!lang || works || isEmbedded()) return
    return whenIdle(() => setWorks(webglWorks()))
  }, [lang, works])

  if (!lang || !works) return null
  const ahead = () => preloadDesk(lang)
  // It takes no room in the row, so nothing in the title bar moves for it, in any look and at any width.
  return (
    <span className="relative h-full w-0 shrink-0">
      <button
        type="button"
        title={label}
        aria-label={label}
        onPointerEnter={ahead}
        onFocus={ahead}
        onClick={openDesk}
        className="view-switch absolute top-1/2 right-[0.62rem] z-10 flex h-[1.3rem] -translate-y-1/2 items-center justify-center rounded-[6px] border border-[#ffbe6b] bg-vsc-titlebar px-[0.52rem] text-(length:--ui-text) font-semibold text-[#ffbe6b] hover:bg-[#ffbe6b] hover:text-[#14172a] max-md:right-2 max-md:h-9 max-md:min-w-11"
      >
        3D
      </button>
    </span>
  )
}
