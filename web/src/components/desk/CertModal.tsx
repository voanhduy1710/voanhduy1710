'use client'

import { useEffect, useRef } from 'react'
import { certDate, type DeskCert } from '@/lib/desk/data'
import type { DeskStrings } from '@/lib/desk/strings'
import type { Lang } from '@/lib/content/types'

const ext = { target: '_blank', rel: 'noopener noreferrer' } as const

/**
 * One certificate, large, with what is printed on it. A native modal dialog: the browser keeps the focus inside and the rest of
 * the page out of reach; `onClose` also runs for Escape and a click outside.
 */
export function CertModal({ certs, no, lang, s, onGo, onClose }: { certs: DeskCert[]; no: number; lang: Lang; s: DeskStrings; onGo: (no: number) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const i = certs.findIndex((c) => c.no === no)
  const c = certs[i]

  useEffect(() => {
    const d = dialog.current
    const before = document.activeElement
    if (d && !d.open) d.showModal()
    return () => {
      d?.close()
      if (before instanceof HTMLElement && before !== document.body && document.contains(before)) before.focus({ preventScroll: true })
    }
  }, [])
  useEffect(() => {
    body.current?.scrollTo(0, 0)
  }, [no])

  if (!c) return null
  const step = (by: number) => onGo(certs[(i + by + certs.length) % certs.length].no)
  const facts: [string, string][] = [
    ...(c.issuer ? [[s.certIssuer, c.issuer] as [string, string]] : []),
    ...(c.date ? [[s.certDate, certDate(c.date, lang)] as [string, string]] : []),
    [s.certStatus, c.status],
    ...(c.hours ? [[s.certHours, lang === 'vi' ? `${c.hours} giờ` : `${c.hours} hours`] as [string, string]] : []),
    ...(c.id ? [[s.certId, c.id] as [string, string]] : []),
  ]
  return (
    <dialog
      ref={dialog}
      className="desk-cert"
      aria-labelledby="desk-cert-title"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          step(e.key === 'ArrowLeft' ? -1 : 1)
        } else if (e.key === 'Escape') {
          // Handled here, so the desk behind does not leave its stop as well.
          e.preventDefault()
          e.stopPropagation()
          onClose()
        }
      }}
    >
      <div className="desk-cert-box">
        <header>
          <h2 id="desk-cert-title">{c.name}</h2>
          <button type="button" className="desk-close" onClick={onClose} aria-label={s.close}>
            ×
          </button>
        </header>
        <div ref={body} className="desk-cert-body">
          <div className="desk-cert-pic">
            {c.large || c.thumb ? (
              // The small picture is there at once and the large one comes over it.
              // eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP
              <img key={c.no} src={c.large ?? c.thumb} alt={c.name} style={c.thumb ? { backgroundImage: `url(${c.thumb})` } : undefined} />
            ) : (
              <div>
                <strong>{c.name}</strong>
                <em>{c.status}</em>
                {!c.completed && <small>{s.certProgress}</small>}
              </div>
            )}
          </div>
          <div className="desk-cert-facts">
            <dl>
              {facts.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            {c.courses && (
              <>
                <h3>
                  {s.certCourses} ({c.courses.length})
                </h3>
                <ol>
                  {c.courses.map((x) => (
                    <li key={x} lang="en">
                      {x}
                    </li>
                  ))}
                </ol>
              </>
            )}
            {(c.verify || c.pdf) && (
              <p className="desk-actions">
                {c.verify && (
                  <a className="desk-primary" href={c.verify} {...ext}>
                    {s.certVerify} ↗
                  </a>
                )}
                {c.pdf && (
                  <a href={c.pdf} {...ext}>
                    {s.certPdf} ↗
                  </a>
                )}
              </p>
            )}
          </div>
        </div>
        <footer>
          <button type="button" onClick={() => step(-1)} aria-label={s.certPrev}>
            ←
          </button>
          <span role="status">{s.certOf(i + 1, certs.length)}</span>
          <button type="button" onClick={() => step(1)} aria-label={s.certNext}>
            →
          </button>
        </footer>
      </div>
    </dialog>
  )
}
