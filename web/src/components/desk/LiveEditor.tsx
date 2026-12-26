'use client'

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { EMBED_LEAVE, EMBED_READY, EMBED_ZOOM } from '@/lib/desk/embed'
import { SCREEN_H, SCREEN_W } from '@/lib/desk/screens'

/** Where the monitor's screen is on the page, in pixels. */
export type ScreenBox = { x: number; y: number; w: number }
export type LiveEditorHandle = { place(box: ScreenBox): void }

const [W, H] = [SCREEN_W / EMBED_ZOOM, SCREEN_H / EMBED_ZOOM]
const GIVE_UP_MS = 20_000

export type EditorState = 'loading' | 'on' | 'failed'

/**
 * The 2D view's own editor window, live on the left monitor: this site in a frame, so there is one editor and not a copy.
 * On wide screens it lies exactly on the monitor (the scene calls `place`) and takes over from the painted picture; where the
 * monitor would be too small to use, it fills the free part of the screen (`flat`).
 */
export function LiveEditor({ ref, lang, title, flat, shown, state, onState, onLeave }: { ref: Ref<LiveEditorHandle>; lang: string; title: string; flat: boolean; shown: boolean; state: EditorState; onState: (s: EditorState) => void; onLeave: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  // One address for its whole life: a new one would load it again.
  const [src] = useState(() => `/${lang}`)

  useImperativeHandle(ref, () => ({
    place({ x, y, w }) {
      if (box.current && !flat) box.current.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${(w / W).toFixed(5)})`
    },
  }), [flat])

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return
      const type = (e.data as { type?: unknown } | null)?.type
      if (type === EMBED_READY) onState('on')
      else if (type === EMBED_LEAVE) onLeave()
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [onState, onLeave])

  useEffect(() => {
    if (state !== 'loading') return
    const t = window.setTimeout(() => onState('failed'), GIVE_UP_MS)
    return () => window.clearTimeout(t)
  }, [state, onState])

  const on = shown && state === 'on'
  return (
    <div ref={box} className="desk-live" data-flat={flat || undefined} data-on={on || undefined} style={flat ? { transform: 'none' } : { width: W, height: H }} {...(on ? {} : { inert: true })}>
      {state !== 'failed' && <iframe ref={frame} src={src} title={title} />}
    </div>
  )
}
