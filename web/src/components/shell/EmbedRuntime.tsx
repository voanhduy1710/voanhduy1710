'use client'

import { useEffect, useLayoutEffect } from 'react'
import { EMBED_LEAVE, EMBED_READY } from '@/lib/desk/embed'
import './embed.css'

/** Something in the editor that Escape closes by itself: an open menu, a dialog, the chat, the search box, the phone's explorer. */
const escapeIsTaken = () =>
  !!document.querySelector('[aria-haspopup="menu"][aria-expanded="true"], [role="dialog"]') ||
  !!document.activeElement?.closest('#claude-chat') ||
  (document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'search')

/** Tells the desk when the window on its monitor is ready, and when Escape should leave it. */
export default function EmbedRuntime() {
  useLayoutEffect(() => {
    // Again here: a language switch renders a new <html>.
    document.documentElement.dataset.embed = 'on'
  }, [])
  useEffect(() => {
    const say = (type: string) => window.parent.postMessage({ type }, window.location.origin)
    let gone = false
    // Only once it looks like the painted picture: fonts in, and on wide screens the lower group (its own chunk; not worth waiting long for).
    const wide = window.matchMedia('(min-width: 768px)').matches
    const until = performance.now() + 5000
    const ready = () => {
      if (gone) return
      if (wide && !document.documentElement.dataset.split && performance.now() < until) return void requestAnimationFrame(ready)
      requestAnimationFrame(() => requestAnimationFrame(() => !gone && say(EMBED_READY)))
    }
    void document.fonts.ready.then(ready)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !escapeIsTaken()) say(EMBED_LEAVE)
    }
    // Capture: asked before the menu that closes on this key has closed.
    window.addEventListener('keydown', onKey, true)
    return () => {
      gone = true
      window.removeEventListener('keydown', onKey, true)
    }
  }, [])
  return null
}
