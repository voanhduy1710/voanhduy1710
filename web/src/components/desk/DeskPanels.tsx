'use client'

import dynamic from 'next/dynamic'
import { Inline } from '@/components/Inline'
import { LanguageFlag, LanguageLevel } from '@/components/LanguageLevel'
import { ContactForm } from '@/components/home/ContactForm'
import { certDate, type DeskCert, type DeskData } from '@/lib/desk/data'
import { cellAt, CHANNEL_MARKS, SKILL_SHEET, type ChannelId } from '@/lib/desk/icons'
import { logoOf, type SkillLogo } from '@/lib/desk/skills'
import { ofHalf, PLACES, stepPlace } from '@/lib/desk/places'
import type { PanelId, SkillHalf } from '@/lib/desk/stops'
import type { DeskStrings } from '@/lib/desk/strings'
import type { DeskPipeline } from '@/lib/desk/pipelines'
import { ViewPicker, type WindowView } from './ViewPicker'

const DeskCv = dynamic(() => import('./DeskCv'), { ssr: false, loading: () => <p role="status">…</p> })

const ext = { target: '_blank', rel: 'noopener noreferrer' } as const

/** The same mark as on the mug. */
export function ChannelIcon({ id }: { id: ChannelId }) {
  return (
    <svg viewBox="0 0 24 24" width={20} height={20} aria-hidden>
      <path d={CHANNEL_MARKS[id]} fill="currentColor" fillRule="evenodd" />
    </svg>
  )
}

/** A logo from the skills sheet, on a light disc like the lights on the wall. */
function SkillIcon({ logo }: { logo: SkillLogo }) {
  const at = cellAt({ cols: SKILL_SHEET.cols, cell: 100 }, logo.cell)
  return (
    <i
      aria-hidden
      style={{
        backgroundImage: `url(${SKILL_SHEET.src})`,
        backgroundSize: `${SKILL_SHEET.cols * 100}% ${SKILL_SHEET.rows * 100}%`,
        backgroundPosition: `${at.x / (SKILL_SHEET.cols - 1)}% ${at.y / (SKILL_SHEET.rows - 1)}%`,
      }}
    />
  )
}

export type CatMoodName = 'idle' | 'happy'
export type CatPanel = { mood: CatMoodName; touch: boolean; muted: boolean; onPet: () => void; onMute: (muted: boolean) => void }

function CertThumb({ c }: { c: DeskCert }) {
  // eslint-disable-next-line @next/next/no-img-element -- tiny pre-sized WebP
  return c.thumb ? <img src={c.thumb} alt="" width={64} height={50} loading="lazy" /> : <i aria-hidden>…</i>
}

/** Where the visitor is among the four close-ups on the wall, and the way to the ones before and after. */
function PlaceNav({ place, data, s, onStep }: { place: number; data: DeskData; s: DeskStrings; onStep: (by: 1 | -1) => void }) {
  const ids = data.pipelines.map((p) => p.id)
  const name = (i: number) => {
    const p = PLACES[i]
    return p.stop === 'skills' ? s.halves[p.part as SkillHalf] : (data.pipelines.find((x) => x.id === p.part)?.title ?? '')
  }
  const all = PLACES.map((_, i) => i).filter((i) => PLACES[i].stop === 'skills' || (ids as string[]).includes(PLACES[i].part))
  const [prev, next] = [stepPlace(place, -1, ids), stepPlace(place, 1, ids)]
  return (
    <nav className="desk-places" aria-label={s.places}>
      <button type="button" onClick={() => onStep(-1)}>
        <small>← {s.placePrev}</small>
        <span>{name(prev)}</span>
      </button>
      <p role="status">
        <span className="desk-sr">{name(place)}: </span>
        {s.placeOf(all.indexOf(place) + 1, all.length)}
      </p>
      <button type="button" onClick={() => onStep(1)}>
        <small>{s.placeNext} →</small>
        <span>{name(next)}</span>
      </button>
    </nav>
  )
}

/** One example pipeline: every step in words, then the README's own text about it. */
function PipelinePanel({ p, s }: { p: DeskPipeline; s: DeskStrings }) {
  return (
    <>
      <h3>{p.title}</h3>
      <p>{p.intro}</p>
      <ol className="desk-steps" aria-label={s.pipelineSteps}>
        {p.steps.map((x) => (
          <li key={x.label}>
            <strong>{x.label}</strong>
            <span>{x.text}</span>
          </li>
        ))}
      </ol>
      <h3>{s.pipelineProof}</h3>
      {p.proof.map((b, i) => (
        <p key={i}>
          <Inline nodes={b} />
        </p>
      ))}
    </>
  )
}

/** The readable HTML content shown beside the 3D view for each stop. Every fact is the README's own text. */
export function PanelBody({
  id,
  data,
  s,
  cat,
  view,
  onPart,
  place,
  onStep,
  onStop,
  onSimple,
}: {
  id: PanelId
  data: DeskData
  s: DeskStrings
  cat: CatPanel
  view: WindowView
  onPart: (part: string | null) => void
  /** The open close-up on the wall (lib/desk/places.ts), and the way to the next one. */
  place: number
  onStep: (by: 1 | -1) => void
  /** Goes to another stop. */
  onStop: (id: PanelId) => void
  onSimple: () => void
}) {
  switch (id) {
    case 'about':
      return (
        <>
          <p className="desk-kicker">
            {data.status && (
              <>
                <span className="desk-dot" aria-hidden /> {data.status}
              </>
            )}
          </p>
          <p className="desk-lead">
            {data.name}, {data.title}
          </p>
          {data.roles.length > 0 && <p className="desk-muted">{data.roles.join(' · ')}</p>}
          {data.summary.map((p, i) => (
            <p key={i}>
              <Inline nodes={p} />
            </p>
          ))}
          <ul className="desk-chips">
            {data.links.map((l) => (
              <li key={l.href}>
                <a href={l.href} {...(/^https?:/.test(l.href) ? ext : {})}>
                  {l.label}
                </a>
              </li>
            ))}
            <li>
              <a href={data.cvPdf} download>
                {s.downloadCv}
              </a>
            </li>
          </ul>
          <button type="button" className="desk-link-btn" onClick={onSimple}>
            {s.fullProfile} →
          </button>
        </>
      )
    case 'projects':
      return (
        <>
          <ul className="desk-cards">
            {data.demos.map((d) => (
              <li key={d.slug} className="desk-card">
                {d.thumb && (
                  // eslint-disable-next-line @next/next/no-img-element -- tiny pre-sized WebP, not worth next/image here
                  <img src={d.thumb} alt="" width={160} height={100} loading="lazy" />
                )}
                <div>
                  <strong>{d.title}</strong>
                  {d.summary && <small>{d.summary}</small>}
                  <span className="desk-card-links">
                    <a href={d.liveUrl} {...ext}>
                      {s.liveDemo} ↗
                    </a>
                    <a href={d.href}>{s.details} →</a>
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <h3>{s.allProjects}</h3>
          <ul className="desk-list">
            {data.projects.map((p) => (
              <li key={p.slug}>
                <a href={p.href}>{p.title}</a>
                {p.liveUrl && (
                  <>
                    {' · '}
                    <a href={p.liveUrl} {...ext}>
                      {s.liveDemo} ↗
                    </a>
                  </>
                )}
                {p.note && <small>{p.note}</small>}
              </li>
            ))}
          </ul>
        </>
      )
    case 'pipelines': {
      const open = data.pipelines.find((p) => p.id === PLACES[place]?.part) ?? data.pipelines[0]
      return (
        <>
          <PlaceNav place={place} data={data} s={s} onStep={onStep} />
          {open && <PipelinePanel p={open} s={s} />}
        </>
      )
    }
    case 'skills':
      return (
        <>
          <PlaceNav place={place} data={data} s={s} onStep={onStep} />
          <p className="desk-muted desk-swipe">{s.placeSwipe}</p>
          {ofHalf(data.skills, place).map((g) => (
            <section key={g.category} className="desk-skills">
              <h3>{g.category}</h3>
              <ul>
                {g.tools.map((t) => {
                  const logo = logoOf(t, g.logos)
                  return (
                    <li key={t}>
                      {logo && <SkillIcon logo={logo} />}
                      <span>{t}</span>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
          {data.moreSkills.length > 0 && (
            <section className="desk-skills">
              <h3>{s.skillsMore}</h3>
              <ul>
                {data.moreSkills.map((l) => (
                  <li key={l.name}>
                    {l.cell >= 0 && <SkillIcon logo={l} />}
                    <span>{l.name}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {data.languages.length > 0 && (
            <button type="button" className="desk-link-btn" onClick={() => onStop('languages')}>
              {s.panelTitles.languages} →
            </button>
          )}
        </>
      )
    case 'languages':
      return (
        <>
          <p>{s.languagesIntro}</p>
          <dl className="desk-langs">
            {data.languages.map((l) => (
              <div key={l.name}>
                <dt>
                  {l.flag && <LanguageFlag id={l.flag} className="desk-flag" />}
                  {l.name}
                </dt>
                <dd>
                  <LanguageLevel level={l} lang={data.lang} starsClass="desk-stars" />
                </dd>
              </div>
            ))}
          </dl>
        </>
      )
    case 'certificates':
      return (
        <>
          <p>{s.certsIntro}</p>
          <ul className="desk-certs">
            {data.certs.map((c) => (
              <li key={c.no}>
                <button type="button" data-cert={c.no} onClick={() => onPart(String(c.no))}>
                  <CertThumb c={c} />
                  <span>
                    <strong>{c.name}</strong>
                    <small>{[c.issuer, c.date && certDate(c.date, data.lang), c.status].filter(Boolean).join(' · ')}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )
    case 'cv':
      return (
        <>
          <p className="desk-actions">
            <a className="desk-primary" href={data.cvPage}>
              {s.openCv} →
            </a>
            <a href={data.cvPdf} download>
              {s.downloadCv}
            </a>
          </p>
          <DeskCv data={data} s={s} />
        </>
      )
    case 'contact':
      return (
        <>
          <ul className="desk-channels">
            {data.channels.map((c) => (
              <li key={c.id}>
                <a href={c.href} data-channel={c.id} {...(/^https?:/.test(c.href) ? ext : {})}>
                  <ChannelIcon id={c.id} />
                  <span>
                    <small>{c.label}</small>
                    {c.text}
                  </span>
                </a>
              </li>
            ))}
          </ul>
          <h3>{data.form.title}</h3>
          <div className="desk-form">
            <ContactForm lang={data.lang} labels={data.form} email={data.email} id="desk-contact" keepDraft />
          </div>
        </>
      )
    case 'cat':
      return (
        <>
          <p role="status">{cat.mood === 'happy' ? s.catHappy : s.catIdle}</p>
          <p className="desk-muted">{cat.touch ? s.catHowTouch : s.catHow}</p>
          <p className="desk-actions">
            <button type="button" className="desk-primary" onClick={cat.onPet}>
              {s.catPet}
            </button>
            <button type="button" className="desk-mute" aria-pressed={!cat.muted} onClick={() => cat.onMute(!cat.muted)}>
              <svg viewBox="0 0 24 24" width={18} height={18} aria-hidden fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z" fill="currentColor" />
                <path d={cat.muted ? 'M16 9.5l5 5M21 9.5l-5 5' : 'M15.5 9a4.2 4.2 0 0 1 0 6M18.2 6.3a8 8 0 0 1 0 11.4'} />
              </svg>
              {cat.muted ? s.purrOff : s.purrOn}
            </button>
          </p>
        </>
      )
    case 'window':
      return <ViewPicker lang={data.lang} s={s} view={view} />
  }
}
