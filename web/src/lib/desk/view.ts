/**
 * Which view of the home page is open: the page itself (2D, the default) or the 3D night desk over it. The address is the only
 * record: `?view=desk` is the desk, everything else is 2D. Nothing is stored, so a plain address always opens in 2D, and reload,
 * links, Back and Forward find the right view by themselves.
 */
import { isEmbedded, IN_MONITOR } from './embed'

export type HomeView = 'desk' | '2d'

export const isDeskAddress = (search: string) => new URLSearchParams(search).get('view') === 'desk'

/** The address of the other view: the rest of the query stays, the open section or stop does not. */
export function addressOf(view: HomeView, { pathname, search }: { pathname: string; search: string }): string {
  const q = new URLSearchParams(search)
  if (view === 'desk') q.set('view', 'desk')
  else q.delete('view')
  const s = q.toString()
  return s ? `${pathname}?${s}` : pathname
}

/**
 * What a history entry of the desk knows. `desk`: the overview is below it, `up` steps down; `part`: the step below is the stop
 * this part belongs to; `over`: the 2D view it was opened from is right below the overview.
 */
export type DeskEntry = { desk?: boolean; up?: number; part?: boolean; over?: boolean }

type State = (DeskEntry & { place?: number }) | null
const state = () => (window.history.state ?? {}) as NonNullable<State>

export const entry = (): DeskEntry => {
  const { desk, up, part, over } = state()
  return { desk, up, part, over }
}
/** The state of an entry that is added, or that takes the place of this one (`place` belongs to shell/readingPosition.ts). */
export const added = (e: DeskEntry = {}): DeskEntry => ({ over: state().over, ...e })
export const replaced = (e: DeskEntry = {}) => ({ place: state().place, over: state().over, ...e })

const VIEW_EVENT = 'home-view'
/** pushState fires no event, so `openDesk` and `closeDesk` tell it themselves. */
export function onHomeView(cb: () => void): () => void {
  window.addEventListener('popstate', cb)
  window.addEventListener(VIEW_EVENT, cb)
  return () => {
    window.removeEventListener('popstate', cb)
    window.removeEventListener(VIEW_EVENT, cb)
  }
}
const tell = () => window.dispatchEvent(new Event(VIEW_EVENT))

let works: boolean | undefined
/** Tried once per visit: it costs a moment, so never while the page loads (see shell/ViewSwitch.tsx). */
export function webglWorks(): boolean {
  if (works === undefined) {
    try {
      const c = document.createElement('canvas')
      const gl = c.getContext('webgl2') || c.getContext('webgl')
      gl?.getExtension('WEBGL_lose_context')?.loseContext()
      works = !!gl
    } catch {
      works = false
    }
  }
  return works
}

/** The view to show now. Without WebGL it is always 2D, and on the desk's own monitor too. */
export const homeView = (): HomeView => (isDeskAddress(window.location.search) && !isEmbedded() && webglWorks() ? 'desk' : '2d')

/** Set when the desk has failed, to the stop it was at: a script that did not load is only asked for again by a fresh page. */
let failedAt: string | null = null

/** "3D": one step further in the browser's history, so Back leads to the 2D view again. */
export function openDesk() {
  const to = addressOf('desk', window.location)
  if (failedAt !== null) return window.location.assign(to + failedAt)
  window.history.pushState({ over: true } satisfies DeskEntry, '', to)
  tell()
}

/** "2D": back to the entry the desk was opened from. Opened by an address (or in the other language) it has none: this entry becomes the 2D view. */
export function closeDesk() {
  const { over, desk, up = 1 } = entry()
  if (over) return window.history.go(desk ? -up - 1 : -1) // popstate tells it
  window.history.replaceState({ place: state().place }, '', addressOf('2d', window.location))
  tell()
}

/** The desk did not come up: the address says 2D again, in the same entry, so nothing tries it a second time by itself. */
export function giveUpDesk() {
  failedAt = window.location.hash
  window.history.replaceState({ place: state().place }, '', addressOf('2d', window.location))
  tell()
}

/**
 * Inline script before the first paint: on a desk address it sets `html[data-desk="on"]` when WebGL works, which shows the cover
 * (home-view.css) instead of a flash of the 2D page. On every other address it does nothing.
 */
export const DESK_BOOT = `(function(){try{if(new URLSearchParams(location.search).get('view')!=='desk'||${IN_MONITOR})return;var c=document.createElement('canvas'),g=c.getContext('webgl2')||c.getContext('webgl'),x=g&&g.getExtension('WEBGL_lose_context');if(x)x.loseContext();if(g)document.documentElement.dataset.desk='on'}catch(e){}})()`
