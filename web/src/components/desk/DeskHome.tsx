'use client'

import dynamic from 'next/dynamic'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { DeskCert, DeskData } from '@/lib/desk/data'
import { Purr, purrMuted, savePurrMuted } from '@/lib/desk/purr'
import { pickQuality, type Quality } from '@/lib/desk/quality'
import { placeOf, PLACES, stepPlace } from '@/lib/desk/places'
import { belowWall, partFromHash, stopFromHash, type PanelId, type SkillHalf } from '@/lib/desk/stops'
import { deskStrings } from '@/lib/desk/strings'
import { added, addressOf, closeDesk, entry, replaced } from '@/lib/desk/view'
import { readView, saveView, viewText, type ViewId } from '@/lib/desk/views'
import { storageWorks } from '@/lib/siteStorage'
import { langCookie } from '@/lib/i18n/pickLang'
import { otherLang } from '@/lib/i18n/paths'
import { CertModal } from './CertModal'
import type { SceneFailure } from './DeskGate'
import { ChannelIcon, PanelBody, type CatMoodName } from './DeskPanels'
import { LiveEditor, type EditorState, type LiveEditorHandle, type ScreenBox } from './LiveEditor'
import { STALL_MS } from './loadDesk'
import { GITHUB_PIN, PIN_IDS } from './pins'
import './desk.css'

const DeskScene = dynamic(() => import('./DeskScene'), { ssr: false })
const WIDE = '(min-width: 900px)'
/** Pixels between the menu and the note over the whole wall. */
const NOTE_GAP = 8

type Env = { quality: Quality; touch: boolean; window: ViewId; keeps: boolean; muted: boolean }
let env: Env | null = null

/** What this browser can do and what the visitor chose before; the choices last for the visit when storage is blocked. */
function readEnv(): Env {
  const touch = window.matchMedia('(pointer: coarse)').matches
  const nav = navigator as Navigator & { deviceMemory?: number }
  return (env = {
    touch,
    window: env?.window ?? readView(),
    keeps: env?.keeps ?? storageWorks(),
    muted: env?.muted ?? purrMuted(),
    quality: pickQuality({
      width: window.innerWidth,
      height: window.innerHeight,
      devicePixelRatio: window.devicePixelRatio,
      coarsePointer: touch,
      hardwareConcurrency: nav.hardwareConcurrency,
      deviceMemory: nav.deviceMemory,
      override: new URLSearchParams(window.location.search).get('quality'),
    }),
  })
}

/** The open stop is the URL hash, so links, reload and the Back button all work. pushState fires no event: `goTo` tells us. */
const HASH_EVENT = 'desk-hash'
const onHash = (cb: () => void) => {
  for (const e of ['hashchange', 'popstate', HASH_EVENT]) window.addEventListener(e, cb)
  return () => {
    for (const e of ['hashchange', 'popstate', HASH_EVENT]) window.removeEventListener(e, cb)
  }
}
const readStop = () => stopFromHash(window.location.hash) ?? null
/** The certificate or close-up on the wall that is open at the stop (`#certificates/3`, `#skills/data`). */
const readPart = () => partFromHash(window.location.hash) ?? null
/**
 * Opening a stop from the overview adds one history entry; going from stop to stop replaces it, and closing goes back to
 * the overview's own entry. So Back closes a panel, and after closing it Back leaves the page instead of reopening it.
 * On the wall there is one more step: the desk, the whole wall, one of its four places. Going from there (or from one
 * certificate) to another stop first goes back to the step below and replaces that one. `then` runs at the new stop.
 */
function goTo(id: PanelId | null, then?: () => void) {
  const { pathname, search } = window.location
  const { desk, up = 1, part } = entry()
  if (!id && desk) return history.go(-up) // popstate tells us
  if (id && part) {
    // `capture`: before anyone reads the address of the step in between.
    const replace = () => {
      const below = entry()
      if (!below.part) history.replaceState(replaced(below.desk ? { desk: true, up: below.up } : {}), '', `#${id}`)
      window.dispatchEvent(new Event(HASH_EVENT))
      then?.()
    }
    window.addEventListener('popstate', replace, { once: true, capture: true })
    return history.back()
  }
  if (id && !readStop()) history.pushState(added({ desk: true, up: 1 }), '', `#${id}`)
  else history.replaceState(replaced(id && desk ? { desk, up } : {}), '', id ? `#${id}` : pathname + search)
  window.dispatchEvent(new Event(HASH_EVENT))
  then?.()
}

/**
 * Opens a certificate, or one of the four places on the wall (lib/desk/places.ts). The first one adds a history entry, so Back
 * closes it and stays at the stop (the whole wall for a place); another one replaces it. `null` goes back to the stop.
 */
function goToPart(id: PanelId, part: string | null) {
  const { desk, up = 1, part: deeper } = entry()
  if (!part) {
    if (deeper) return history.back()
    history.replaceState(replaced(desk ? { desk, up } : {}), '', `#${id === 'pipelines' ? 'skills' : id}`)
  } else if (readPart()) history.replaceState(replaced(entry()), '', `#${id}/${part}`)
  else history.pushState(added({ desk, up: up + 1, part: true }), '', `#${id}/${part}`)
  window.dispatchEvent(new Event(HASH_EVENT))
}

/** Which place on the wall is open now (-1: none). */
const placeNow = () => placeOf(readStop(), readPart())

/** A link straight to a place on the wall: puts the whole wall under it, so that Back goes there first. */
function wallBelow() {
  if (placeNow() < 0 || entry().part) return
  const here = window.location.hash
  history.replaceState(replaced(), '', '#skills')
  history.pushState(added({ part: true }), '', here)
}

const REDUCED = '(prefers-reduced-motion: reduce)'
const onReduced = (cb: () => void) => {
  const m = window.matchMedia(REDUCED)
  m.addEventListener('change', cb)
  return () => m.removeEventListener('change', cb)
}
const onWidth = (cb: () => void) => {
  const m = window.matchMedia(WIDE)
  m.addEventListener('change', cb)
  return () => m.removeEventListener('change', cb)
}
const onVisible = (cb: () => void) => {
  document.addEventListener('visibilitychange', cb)
  return () => document.removeEventListener('visibilitychange', cb)
}

export type DeskHomeProps = { data: DeskData; onFail: (why: SceneFailure) => void }

/**
 * The 3D night desk over the home page, with its top navigation, label pins and the readable panel for each stop. It is there only
 * while the desk is the open view: DeskGate fetches it, makes the 2D page underneath inert, and shows that page again when
 * the desk is closed or fails.
 */
export function DeskHome({ data, onFail }: DeskHomeProps) {
  const s = deskStrings(data.lang)
  const panelRef = useRef<HTMLElement>(null)
  const pinHost = useRef<HTMLDivElement>(null)
  const spotHost = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLSpanElement>(null)
  const lastTrigger = useRef<HTMLElement | null>(null)
  const [found] = useState(readEnv)
  const active = useSyncExternalStore(onHash, readStop, () => null)
  const reducedMotion = useSyncExternalStore(onReduced, () => window.matchMedia(REDUCED).matches, () => false)
  const paused = useSyncExternalStore(onVisible, () => document.hidden, () => false)
  const [ready, setReady] = useState(false)
  const part = useSyncExternalStore(onHash, readPart, () => null)
  const [cat, setCat] = useState<CatMoodName>('idle')
  const [pets, setPets] = useState(0)
  // The place on the wall under the pointer or the focus (-1: none): it lights up.
  const [lit, setLit] = useState(-1)
  // The view outside the window: the wanted one, the one that hangs there, and one that would not load.
  const [wanted, setWanted] = useState<ViewId | null>(null)
  const [shown, setShown] = useState<ViewId | null>(null)
  const [viewFailed, setViewFailed] = useState<ViewId | null>(null)
  const [panel, setPanel] = useState({ side: 0, bottom: 0, top: 0, header: 0 })
  const nav = useRef<HTMLElement>(null)
  const who = useRef<HTMLDivElement>(null)
  const beat = useRef(0)

  const open = useCallback(
    (id: PanelId, part?: string) => {
      const from = document.activeElement
      if (from instanceof HTMLElement && from !== document.body && !panelRef.current?.contains(from) && !from.closest('.desk-spots')) lastTrigger.current = from
      setLit(-1)
      if (part) {
        if (readStop() !== 'skills' && placeNow() < 0) goTo('skills', () => goToPart(id, part))
        else goToPart(id, part)
      } else if (id === 'skills' && placeNow() >= 0) goToPart(id, null)
      else goTo(id)
    },
    [],
  )
  const close = useCallback(() => goTo(null), [])
  /** One level back: from a place to the whole wall, from there (and from every other stop) to the desk. */
  const up = useCallback(() => {
    setLit(-1)
    if (placeNow() >= 0) goToPart('skills', null)
    else goTo(null)
  }, [])

  const setPart = useCallback((to: string | null) => {
    const at = readStop()
    // Asked twice (Escape and the browser's own closing of the window): once is enough.
    if (at && (to || readPart())) goToPart(at, to)
  }, [])
  // The whole wall and its four close-ups: next and previous go round those.
  const place = placeOf(active, part)
  const pipelineIds = data.pipelines.map((p) => p.id).join()
  const step = useCallback(
    (by: 1 | -1) => {
      const now = placeOf(readStop(), readPart())
      if (now < 0) return
      const to = PLACES[stepPlace(now, by, pipelineIds.split(','))]
      open(to.stop, to.part)
    },
    [open, pipelineIds],
  )
  const wall = active === 'skills' && place < 0
  useEffect(() => {
    if (ready) wallBelow()
  }, [ready])
  const certNo = active === 'certificates' ? (data.certs.find((c) => String(c.no) === part)?.no ?? null) : null

  // The purr: only while the cat is being stroked, and only when the visitor has not muted it.
  const purr = useRef<Purr | null>(null)
  const [muted, setMuted] = useState<boolean | null>(null)
  const quiet = muted ?? found.muted
  useEffect(() => {
    if (!purr.current && cat !== 'happy') return
    purr.current ??= new Purr()
    purr.current.muted = quiet
    purr.current.play(cat === 'happy' && active === 'cat' && !paused)
  }, [cat, quiet, active, paused])
  useEffect(() => () => {
    purr.current?.dispose()
    purr.current = null
  }, [])
  const onMute = useCallback((m: boolean) => {
    savePurrMuted(m)
    if (env) env = { ...env, muted: m }
    setMuted(m)
  }, [])

  // The live editor on the left monitor: fetched when the camera has come to it, gone again after the visitor leaves.
  const editor = useRef<LiveEditorHandle>(null)
  const [near, setNear] = useState(false)
  const [kept, setKept] = useState(false)
  const [editorState, setEditorState] = useState<EditorState>('loading')
  const [details, setDetails] = useState(false)
  const flat = useSyncExternalStore(onWidth, () => !window.matchMedia(WIDE).matches, () => false)
  const atAbout = active === 'about' && ready
  const arrived = atAbout && (near || flat)
  if (arrived && !kept) setKept(true)
  useEffect(() => {
    if (atAbout) return
    const t = window.setTimeout(() => {
      setKept(false)
      setNear(false)
      setEditorState('loading')
      setDetails(false)
    }, 450)
    return () => window.clearTimeout(t)
  }, [atAbout])
  const nearNow = useRef(false)
  const onScreen = useCallback((box: ScreenBox, isNear: boolean) => {
    editor.current?.place(box)
    if (isNear === nearNow.current) return
    nearNow.current = isNear
    if (isNear) setNear(true)
  }, [])
  useEffect(() => {
    if (!atAbout) nearNow.current = false
  }, [atAbout])
  const compact = active === 'about' && !details && editorState !== 'failed'

  // Left and right go to the previous and next close-up on the wall.
  useEffect(() => {
    if (place < 0) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]')) return
      e.preventDefault()
      step(e.key === 'ArrowLeft' ? -1 : 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [place, step])

  // Another close-up is another page of the panel: it starts at its top.
  useEffect(() => {
    if (place >= 0) panelRef.current?.querySelector('.desk-panel-body')?.scrollTo(0, 0)
  }, [place])

  // Esc goes one level back.
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      up()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, up])

  // Focus: into the panel heading when it opens, back to where it came from when it closes.
  const wasOpen = useRef(false)
  const wasPlace = useRef(-1)
  useEffect(() => {
    const from = wasPlace.current
    wasPlace.current = place
    if (active) {
      wasOpen.current = true
      // Back at the whole wall: on the place the visitor comes from.
      const last = active === 'skills' && place < 0 && from >= 0 ? spotHost.current?.querySelector<HTMLElement>(`[data-spot="${from}"]`) : null
      if (last) last.focus({ preventScroll: true })
      // Not away from the buttons that go to the next close-up, so they can be pressed again.
      else if (!document.activeElement?.closest('.desk-places')) panelRef.current?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true })
    } else if (wasOpen.current) {
      wasOpen.current = false
      const t = lastTrigger.current
      if (t && t !== document.body && document.contains(t)) t.focus({ preventScroll: true })
    }
  }, [active, place])

  // Measure the panel so the camera can frame the object in the free part of the screen.
  useEffect(() => {
    const el = panelRef.current
    if (!el) return
    const measure = () => {
      const wide = window.matchMedia(WIDE).matches && !el.hasAttribute('data-compact')
      const top = Math.round(nav.current?.getBoundingClientRect().bottom ?? 0)
      const header = Math.round(Math.max(top, who.current?.getBoundingClientRect().bottom ?? 0))
      if (!active) return setPanel({ side: 0, bottom: 0, top: wide ? 0 : top, header })
      // The whole wall has only a note under the menu; below it everything is free.
      if (el.hasAttribute('data-note')) {
        const end = header + NOTE_GAP + el.offsetHeight
        return setPanel({ side: 0, bottom: belowWall(window.innerWidth, window.innerHeight, end), top: end, header })
      }
      // Layout size, not the box on screen: that one is still sliding in.
      setPanel(wide ? { side: window.innerWidth - el.offsetLeft, bottom: 0, top, header } : { side: 0, bottom: window.innerHeight - el.offsetTop, top, header })
    }
    const ro = new ResizeObserver(measure) // also reports once on observe
    ro.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [active, wall, compact])

  // Loading shows progress, fails, or is given up here when nothing arrives any more (a file that never finishes).
  const loading = !ready && !paused
  useEffect(() => {
    if (!loading) return
    beat.current = performance.now()
    const t = window.setInterval(() => {
      if (performance.now() - beat.current > STALL_MS) onFail('load')
    }, 1000)
    return () => window.clearInterval(t)
  }, [loading, onFail])

  const saved = found.window
  const outside = shown ?? saved
  const chosen = useRef<ViewId | null>(null)
  const chooseView = useCallback((id: ViewId) => {
    chosen.current = id
    setViewFailed(null)
    setWanted(id)
  }, [])
  const onView = useCallback((id: ViewId) => {
    setShown(id)
    // Kept only once it hangs there, and only when the visitor chose it.
    if (chosen.current !== id) return
    chosen.current = null
    saveView(id)
    if (env) env = { ...env, window: id } // for the rest of this visit, also when storage is blocked
  }, [])
  // Never a new function: the scene would drop the picture it is fetching and start over.
  const hanging = useRef(outside)
  useEffect(() => {
    hanging.current = outside
  }, [outside])
  const onViewFailed = useCallback((id: ViewId) => {
    chosen.current = null
    setViewFailed(id)
    setWanted(hanging.current)
  }, [])
  const onOpenCert = useCallback((c: DeskCert) => setPart(String(c.no)), [setPart])
  const onReady = useCallback(() => setReady(true), [])
  const onProgress = useCallback((p: number) => {
    beat.current = performance.now()
    if (bar.current) bar.current.style.transform = `scaleX(${p})`
  }, [])

  const other = otherLang(data.lang)
  const navItems: [PanelId, string][] = [
    ['projects', s.navProjects],
    ['skills', s.navSkills],
    ['certificates', s.navCerts],
    ['cv', s.navCv],
    ['contact', s.navContact],
  ]

  return (
    <div data-desk-overlay className={`desk ${active ? 'desk-away' : ''} ${ready ? 'desk-ready' : ''}`} lang={data.lang}>
      <DeskScene
        data={data}
        strings={s}
        quality={found.quality}
        active={active}
        onSelect={open}
        place={place}
        onStep={step}
        lit={lit}
        spotHost={spotHost}
        panel={panel}
        reducedMotion={reducedMotion}
        paused={paused}
        pets={pets}
        onCat={setCat}
        onScreen={onScreen}
        view={wanted ?? saved}
        onView={onView}
        onViewFailed={onViewFailed}
        onOpenCert={onOpenCert}
        onReady={onReady}
        onProgress={onProgress}
        onError={onFail}
        pinHost={pinHost}
      />

      <header className="desk-top">
        <div ref={who} className="desk-who">
          <strong>{data.name}</strong>
          <span>{data.title}</span>
        </div>
        <nav ref={nav} aria-label={s.nav} className="desk-nav">
          {navItems.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={active === id || (id === 'skills' && place >= 0)} onClick={() => (active === id && place < 0 ? close() : open(id))}>
              {label}
            </button>
          ))}
          {data.github && (
            <a href={data.github} target="_blank" rel="noopener noreferrer" className="desk-gh" aria-label={`${s.githubProfile} (${s.newTab})`} title={s.githubProfile}>
              <ChannelIcon id="github" />
            </a>
          )}
          <a
            href={`${addressOf('desk', { pathname: `/${other}`, search: window.location.search })}${active ? `#${active}${part ? `/${part}` : ''}` : ''}`}
            hrefLang={other}
            lang={other}
            aria-label={s.switchLangLabel}
            className="desk-lang"
            onClick={() => {
              document.cookie = langCookie(other, window.location.protocol === 'https:')
            }}
          >
            {s.switchLang}
          </a>
          <button type="button" className="desk-switch desk-simple" aria-label={s.view2d} title={s.view2d} onClick={closeDesk}>
            {s.to2d}
          </button>
        </nav>
      </header>

      {!ready && (
        <div className="desk-loading" role="status">
          <p className="desk-loading-name">{data.name}</p>
          <p className="desk-loading-title">{data.title}</p>
          <p className="desk-loading-msg">
            {s.loading}
          </p>
          <span className="desk-progress" aria-hidden>
            <span ref={bar} />
          </span>
        </div>
      )}

      {/* Labels over the objects; the scene moves them (see scene/Pins.tsx). */}
      <div ref={pinHost} className="desk-pins" {...(!ready || active ? { inert: true } : {})}>
        {PIN_IDS.map((id) => (
          <button key={id} type="button" data-pin={id} className="desk-pin" onClick={() => open(id)}>
            <span>{id === 'window' ? viewText(data.lang, outside).name : s.pins[id]}</span>
          </button>
        ))}
        {data.github && (
          <a data-pin={GITHUB_PIN.id} className="desk-pin" href={data.github} target="_blank" rel="noopener noreferrer" aria-label={`${s.githubProfile} (${s.newTab})`}>
            <span>GitHub ↗</span>
          </a>
        )}
      </div>

      <p className="desk-hint" aria-hidden={!ready}>
        {found.touch ? s.hintTouch : s.hint}
      </p>

      {kept && (
        <LiveEditor ref={editor} lang={data.lang} title={s.editorTitle} flat={flat} shown={arrived && !(flat && details)} state={editorState} onState={setEditorState} onLeave={close} />
      )}

      <section ref={panelRef} className="desk-panel" data-compact={compact || undefined} data-note={wall || undefined} data-stop={active ?? undefined} aria-hidden={!active} aria-labelledby="desk-panel-title" style={wall ? { top: panel.header + NOTE_GAP } : undefined} {...(!active ? { inert: true } : {})}>
        {wall && (
          <>
            <div className="desk-panel-body">
              <h2 id="desk-panel-title" tabIndex={-1}>
                {s.wallTitle}
              </h2>
              <p>{s.wallIntro}</p>
              <p>{found.touch ? s.wallTap : s.wallClick}</p>
            </div>
            <button type="button" className="desk-close" onClick={close} aria-label={s.back} title={s.back}>
              ×
            </button>
          </>
        )}
        {active && !wall && (
          <>
            <div className="desk-panel-head">
              <h2 id="desk-panel-title" tabIndex={-1}>
                {active === 'window' ? viewText(data.lang, outside).name : s.panelTitles[active]}
              </h2>
              {active === 'about' && editorState !== 'failed' && (
                <button type="button" className="desk-more" aria-expanded={details} onClick={() => setDetails((d) => !d)}>
                  {details ? s.editorLess : s.editorDetails}
                </button>
              )}
              {compact && (
                <button type="button" className="desk-more" onClick={close}>
                  ← {s.back}
                </button>
              )}
              {!compact && (
                <button type="button" className="desk-close" onClick={close} aria-label={s.close}>
                  ×
                </button>
              )}
            </div>
            {compact && (
              <p role="status" className="desk-editor-state">
                {editorState === 'loading' ? s.editorLoading : ''}
              </p>
            )}
            <div className="desk-panel-body" hidden={compact}>
              {active === 'about' && editorState === 'failed' && <p role="status">{s.editorFailed}</p>}
              <PanelBody id={active} data={data} s={s} cat={{ mood: cat, touch: found.touch, muted: quiet, onPet: () => setPets((n) => n + 1), onMute }} onPart={setPart} place={place} onStep={step} view={{ shown: outside, pending: wanted && wanted !== outside ? wanted : null, failed: viewFailed, kept: found.keeps, choose: chooseView }} onStop={open} onSimple={closeDesk} />
            </div>
            {!compact && (
              <button type="button" className="desk-back" onClick={up}>
                ← {place >= 0 ? s.backWall : s.back}
              </button>
            )}
          </>
        )}
      </section>
      {/* The whole wall: a frame over each of its four places, to click or to reach with Tab (placed by scene/Pins.tsx). */}
      <div ref={spotHost} className="desk-spots" role="group" aria-label={s.places}>
        {wall &&
          ready &&
          PLACES.map((p, i) => {
            const title = p.stop === 'skills' ? s.halves[p.part as SkillHalf] : data.pipelines.find((x) => x.id === p.part)?.title
            if (!title) return null
            return <button key={p.part} type="button" data-spot={i} aria-label={title} data-lit={lit === i || undefined} onClick={() => open(p.stop, p.part)} onPointerEnter={() => setLit(i)} onPointerLeave={() => setLit(-1)} onFocus={() => setLit(i)} onBlur={() => setLit(-1)} />
          })}
      </div>
      {certNo !== null && <CertModal certs={data.certs} no={certNo} lang={data.lang} s={s} onGo={(no) => setPart(String(no))} onClose={() => setPart(null)} />}
    </div>
  )
}
