'use client'

import { Component, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentType, type ReactNode } from 'react'
import type { Lang } from '@/lib/content/types'
import type { DeskData } from '@/lib/desk/data'
import { isEmbedded } from '@/lib/desk/embed'
import { inertOutside } from '@/lib/desk/inert'
import { DESK_BOOT, giveUpDesk, homeView, onHomeView, openDesk, type HomeView } from '@/lib/desk/view'
import type { DeskHomeProps } from './DeskHome'
import { loadDesk, loadDeskJson, preloadDesk } from './loadDesk'

const never = () => () => {}

/** The pre-paint boot script (server render and hydration only, like IdeBoot). */
function DeskBoot() {
  const hydratingOrServer = useSyncExternalStore(never, () => false, () => true)
  if (!hydratingOrServer) return null
  return <script id="desk-boot" dangerouslySetInnerHTML={{ __html: DESK_BOOT }} />
}

/** Why the desk is not up: something did not download (worth another try) or this browser / graphics chip gave up. */
export type SceneFailure = 'load' | 'device'

class DeskBoundary extends Component<{ onError: (why: SceneFailure) => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(e: unknown) {
    this.props.onError(e instanceof Error && /ChunkLoad|loading chunk|import/i.test(`${e.name} ${e.message}`) ? 'load' : 'device')
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

export type DeskGateLabels = { loading: string; loadFailed: string; deviceFailed: string; tryAgain: string; close: string }

type Embed = { EmbedAbout: ComponentType<{ data: DeskData; closeLabel: string }>; data: DeskData }

/**
 * The way to the 3D night desk, on the home page. This is all that the 2D view loads of it: three.js, the desk's own code, styles,
 * data, pictures and models are fetched when the desk is wanted (the "3D" button, or an address with `?view=desk`). While it
 * covers the page, everything underneath is inert; when it cannot come up, the page is simply there, with a message.
 */
export function DeskGate({ lang, name, title, labels }: { lang: Lang; name: string; title: string; labels: DeskGateLabels }) {
  const root = useRef<HTMLDivElement>(null)
  // null: not known yet (server render and hydration); the boot script has already shown the cover if the desk is wanted.
  const wanted = useSyncExternalStore<HomeView | null>(onHomeView, homeView, () => null)
  const embedded = useSyncExternalStore(never, isEmbedded, () => false)
  const [desk, setDesk] = useState<{ DeskHome: ComponentType<DeskHomeProps>; data: DeskData } | null>(null)
  const [embed, setEmbed] = useState<Embed | null>(null)
  const [failure, setFailure] = useState<SceneFailure | null>(null)
  const view = failure ? '2d' : wanted

  const onFail = useCallback((why: SceneFailure) => {
    setFailure(why)
    giveUpDesk()
  }, [])

  useEffect(() => {
    if (view !== 'desk' || desk) return
    let alive = true
    preloadDesk(lang)
    loadDesk(lang).then(
      (d) => alive && setDesk(d),
      (e: unknown) => {
        if (!alive) return
        console.warn('the desk failed to load', e)
        onFail('load')
      },
    )
    return () => {
      alive = false
    }
  }, [view, desk, lang, onFail])

  // On the monitor of the desk this page is the editor and nothing else.
  useEffect(() => {
    if (!embedded) return
    let alive = true
    Promise.all([import('./EmbedAbout'), loadDeskJson(lang)]).then(
      ([{ EmbedAbout }, data]) => alive && setEmbed({ EmbedAbout, data }),
      () => {}, // the window works without its lower half
    )
    return () => {
      alive = false
    }
  }, [embedded, lang])

  // Reflect the view on <html> (CSS shows the overlay) and keep the page underneath inert while the desk is up.
  useLayoutEffect(() => {
    if (!view) return
    const html = document.documentElement
    if (view !== 'desk') return void delete html.dataset.desk
    html.dataset.desk = 'on'
    const undo = root.current ? inertOutside(root.current) : () => {}
    return () => {
      undo()
      delete html.dataset.desk
    }
  }, [view])

  // The button that switched the view goes away with it: the focus moves to the one that leads back. Not when the page opens.
  // (All of them: Next keeps the page in the other language in the document, hidden, and a hidden button takes no focus.)
  const before = useRef<HomeView | null>(null)
  useEffect(() => {
    if (!view || (view === 'desk' && !desk)) return
    if (before.current && before.current !== view) document.querySelectorAll<HTMLElement>(view === 'desk' ? '.desk-simple' : '.view-switch').forEach((b) => b.focus({ preventScroll: true }))
    before.current = view
  }, [view, desk])

  if (embedded) return embed && <embed.EmbedAbout data={embed.data} closeLabel={labels.close} />
  return (
    <>
      <DeskBoot />
      {failure && (
        <p role="status" className="desk-failed">
          <span>{failure === 'load' ? labels.loadFailed : labels.deviceFailed}</span>
          <button type="button" onClick={openDesk}>
            {labels.tryAgain}
          </button>
        </p>
      )}
      <div ref={root} data-desk-root>
        <div className="desk-cover" role="status">
          <p>{name}</p>
          <p>{title}</p>
          <p>{labels.loading}</p>
        </div>
        {view === 'desk' && desk && (
          <DeskBoundary onError={onFail}>
            <desk.DeskHome data={desk.data} onFail={onFail} />
          </DeskBoundary>
        )}
      </div>
    </>
  )
}
