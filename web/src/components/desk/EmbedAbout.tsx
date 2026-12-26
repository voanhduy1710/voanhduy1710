'use client'

import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import type { DeskData } from '@/lib/desk/data'
import { introCode, type Token } from '@/lib/desk/screens'
import { CloseIcon, MoreIcon, PageIcon, SplitEditorIcon } from '@/components/shell/icons'
import { LOWER_GROUP_ID } from '@/components/shell/EmbedFrame'

/** The editor theme's colours, as in editorPaint.ts. */
export const SYNTAX: Record<Token['c'], string> = { kw: '#569cd6', var: '#4fc1ff', prop: '#9cdcfe', str: '#ce9178', punc: '#d4d4d4', com: '#6a9955', fn: '#dcdcaa', num: '#b5cea8' }

const WIDE = '(min-width: 768px)'

/**
 * The lower editor group of the window on the monitor: `about.ts`, as painted in the overview. It makes room as soon as
 * another file or section is opened, and comes back with "About Me".
 */
export function EmbedAbout({ data, closeLabel }: { data: DeskData; closeLabel: string }) {
  const [open, setOpen] = useState(() => window.matchMedia(WIDE).matches)
  const lines = useMemo(() => introCode(data), [data])

  useEffect(() => {
    const html = document.documentElement
    if (open) html.dataset.split = 'on'
    else delete html.dataset.split
    return () => {
      delete html.dataset.split
    }
  }, [open])

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest('a') : null
      if (!a || a.target === '_blank' || a.hasAttribute('download') || a.origin !== window.location.origin) return
      const home = a.pathname.replace(/\/$/, '') === `/${data.lang}`
      setOpen(home && (!a.hash || a.hash === '#about') && window.matchMedia(WIDE).matches)
    }
    const pane = document.getElementById('editor')
    const onScroll = () => pane && pane.scrollTop > 40 && setOpen(false)
    document.addEventListener('click', onClick, true)
    pane?.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      document.removeEventListener('click', onClick, true)
      pane?.removeEventListener('scroll', onScroll)
    }
  }, [data.lang])

  const slot = document.getElementById(LOWER_GROUP_ID)
  if (!open || !slot) return null
  return createPortal(
    <section className="lower-group" aria-label="about.ts">
      <div className="lower-tabs">
        <div>
          <PageIcon icon="typescript" />
          about.ts
          <button type="button" aria-label={`${closeLabel} about.ts`} title={closeLabel} onClick={() => setOpen(false)}>
            <CloseIcon className="size-[9px]" />
          </button>
        </div>
        <span aria-hidden>
          <SplitEditorIcon className="size-[16px]" />
          <MoreIcon className="size-[16px]" />
        </span>
      </div>
      <p className="lower-crumbs" aria-hidden>
        voanhduy1710 › src › about.ts › me
      </p>
      <div className="lower-code" tabIndex={0} role="group" aria-label="about.ts">
        <pre>
          {lines.map((l, i) => (
            <span key={i}>
              <i aria-hidden>{i + 1}</i>
              {l.map((t, k) => (
                <span key={k} style={{ color: SYNTAX[t.c] }}>
                  {t.t}
                </span>
              ))}
            </span>
          ))}
        </pre>
      </div>
      <div className="lower-map" aria-hidden>
        {lines.flatMap((l, i) => {
          const from = l.map((_, k) => l.slice(0, k).reduce((n, t) => n + t.t.length, 0))
          return l.map((t, k) => {
            const lead = t.t.length - t.t.trimStart().length
            return <b key={`${i}.${k}`} style={{ left: 5.7 + (from[k] + lead) * 0.964, top: i * 3.57, width: Math.max(t.t.trim().length * 0.964 - 0.7, 0), background: SYNTAX[t.c] }} />
          })
        })}
      </div>
    </section>,
    slot,
  )
}
