import type { ContactFormLabels } from '@/components/home/ContactForm'
import type { SiteContent } from '@/lib/content'
import { inlineText } from '@/lib/content/inline'
import type { Inline, Lang } from '@/lib/content/types'
import { certificateHref, certificatePdfUrl, isCompleted } from '@/lib/certificates'
import type { CvHtml } from '@/lib/cv/html'
import type { EditorChrome } from './editor'
import certFacts from './certDetails.json'
import type { ChannelId } from './icons'
import { pipelinesFrom, type DeskPipeline } from './pipelines'
import { contactFormLabels } from '@/lib/i18n/formLabels'
import { spokenLanguages, type SpokenLanguage } from '@/lib/spokenLanguages'
import { groupSkills, type SkillGroup, type SkillLogo } from './skills'

/**
 * Everything the 3D desk shows, as plain serialisable data built on the server from the README content (never
 * invented); app/[lang]/desk.json serves it. Facts in panels are the README's own sentences.
 */

export type DeskDemo = {
  slug: string
  title: string
  liveUrl: string
  /** In-site project page. */
  href: string
  /** Small WebP picture of the project (scripts/desk-thumbs.ts); undefined when missing. */
  thumb?: string
  note?: string
  /** First line of the project's description or bullets, as plain text. */
  summary: string
}

export type DeskProject = { slug: string; title: string; href: string; liveUrl?: string; note?: string; group: string }

export type DeskCert = {
  no: number
  name: string
  /** The certificate's page on this site, or the README's link when there is no PDF. */
  href?: string
  status: string
  completed: boolean
  thumb?: string
  /** The same picture, large; loaded when the certificate is opened. */
  large?: string
  /** The issuer's page that confirms it (the README's link). */
  verify?: string
  pdf?: string
} & CertFacts

/** Printed on the certificate (scripts/render-cert-thumbs.py reads its PDF); what it does not say is missing here too. */
export type CertFacts = { issuer?: string; date?: string; hours?: number; id?: string; courses?: string[] }

export type DeskJob = { company: string; role: string; period: string; location: string; bullets: Inline[][] }

export type DeskLink = { label: string; href: string }

export type DeskContactItem = { label: string; value: Inline[] }

/** A way to get in touch that the README gives; `text` is what to show (address, number, profile). */
export type DeskChannel = { id: ChannelId; label: string; href: string; text: string }

export type DeskData = {
  lang: Lang
  name: string
  title: string
  status?: string
  roles: string[]
  summary: Inline[][]
  /** Up to four projects with a live demo, in README order: the right monitor's 2 by 2 grid. */
  demos: DeskDemo[]
  projects: DeskProject[]
  certs: DeskCert[]
  jobs: DeskJob[]
  /** The README's skills table with its tech-stack logos, and the logos the table does not mention. */
  skills: SkillGroup[]
  moreSkills: SkillLogo[]
  /** The languages the owner speaks and how well (lib/spokenLanguages.ts). */
  languages: SpokenLanguage[]
  /** The two examples under the skill lights. */
  pipelines: DeskPipeline[]
  links: DeskLink[]
  contact: DeskContactItem[]
  /** Printed on the mug, in this order; only channels the README has. */
  channels: DeskChannel[]
  /** The owner's GitHub profile. */
  github?: string
  /** In-site CV page and the README's CV PDF for this language. */
  cvPage: string
  cvPdf: string
  /** The sheet of the CV page (one source: public/cv/CV_*.html). */
  cv: CvHtml
  /** Fallback address for the contact form (the README's mailto link). */
  email?: string
  form: ContactFormLabels
  /** The editor window on the left monitor. */
  editor: EditorChrome
}

/** How many demos the right monitor holds. */
export const DEMO_SLOTS = 4

const plain = (lines: Inline[][] | undefined) => (lines && lines[0] ? inlineText(lines[0]).trim() : '')

/** The first `DEMO_SLOTS` projects that have a live demo, in README order. */
export function pickDemos(projects: SiteContent['projects']): SiteContent['projects'] {
  return projects.filter((p) => !!p.liveUrl).slice(0, DEMO_SLOTS)
}

export const demoThumbPath = (slug: string) => `/desk/previews/${slug}.webp`
export const certThumbPath = (no: number) => `/desk/certs/${no}.webp`
export const certLargePath = (no: number) => `/desk/certs/${no}-large.webp`

const isPhone = (text: string) => /^[+(]?[\d\s().+-]{8,}$/.test(text) && text.replace(/\D/g, '').length >= 8

/** The contact channels in the README: its profile links, its mailto link and the phone number of the contact section. */
export function channelsFrom(header: SiteContent['header'], contact: SiteContent['contact']): DeskChannel[] {
  const link = (test: RegExp) => header.links.find((l) => test.test(l.href))
  const out: DeskChannel[] = []
  const mail = link(/^mailto:/i)
  if (mail) out.push({ id: 'email', label: mail.label, href: mail.href, text: mail.href.replace(/^mailto:/i, '').split('?')[0] })
  for (const c of contact) {
    const text = inlineText(c.value).trim()
    if (isPhone(text) && !out.some((o) => o.id === 'phone')) out.push({ id: 'phone', label: c.label, href: `tel:${text.replace(/[^\d+]/g, '')}`, text })
  }
  const github = link(/^https?:\/\/(www\.)?github\.com\//i)
  if (github) out.push({ id: 'github', label: github.label, href: github.href, text: github.href.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '') })
  const linkedin = link(/^https?:\/\/([a-z]+\.)?linkedin\.com\//i)
  if (linkedin) out.push({ id: 'linkedin', label: linkedin.label, href: linkedin.href, text: linkedin.href.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '') })
  return out
}

export function deskDataFrom(
  content: SiteContent,
  lang: Lang,
  opts: { certPdfs: ReadonlySet<number>; hasFile: (publicPath: string) => boolean; cv: CvHtml; editor: EditorChrome },
): DeskData {
  const { header } = content
  const demos = pickDemos(content.projects).map<DeskDemo>((p) => ({
    slug: p.slug,
    title: p.title,
    liveUrl: p.liveUrl as string,
    href: `/${lang}/projects/${p.slug}`,
    thumb: opts.hasFile(demoThumbPath(p.slug)) ? demoThumbPath(p.slug) : undefined,
    note: p.note,
    summary: plain(p.description) || plain(p.bullets),
  }))
  const certs = content.certifications.map<DeskCert>((c) => {
    // isCompleted() reads the English README only (the certificate sync relies on that); the desk reads both.
    const completed = isCompleted(c.status) || c.status.trim().toLowerCase() === 'đã hoàn thành'
    const hasPdf = opts.certPdfs.has(c.no)
    return {
      no: c.no,
      name: c.name,
      status: c.status,
      completed,
      href: hasPdf ? certificateHref(lang, c.no) : c.href,
      thumb: hasPdf && opts.hasFile(certThumbPath(c.no)) ? certThumbPath(c.no) : undefined,
      large: hasPdf && opts.hasFile(certLargePath(c.no)) ? certLargePath(c.no) : undefined,
      verify: c.href,
      pdf: hasPdf ? certificatePdfUrl(c.no) : undefined,
      ...(hasPdf ? (certFacts as Record<string, CertFacts>)[c.no] : {}),
    }
  })
  const links = header.links.filter((l) => !/\.pdf$/i.test(l.href.split(/[?#]/)[0]))
  const email = header.links.find((l) => /^mailto:/i.test(l.href))?.href.replace(/^mailto:/i, '').split('?')[0]
  const { groups, more } = groupSkills(content.skills, content.techStack)
  const channels = channelsFrom(header, content.contact)
  return {
    lang,
    name: header.name,
    title: header.title,
    status: header.status,
    roles: header.roles,
    summary: content.summary,
    demos,
    projects: content.projects.map((p) => ({ slug: p.slug, title: p.title, href: `/${lang}/projects/${p.slug}`, liveUrl: p.liveUrl, note: p.note, group: p.group })),
    certs,
    jobs: content.experience.map((e) => ({ company: e.company, role: e.role, period: e.period, location: e.location, bullets: e.bullets })),
    skills: groups,
    moreSkills: more,
    languages: spokenLanguages(content.languages, lang),
    pipelines: pipelinesFrom(lang, content.experience.flatMap((e) => e.bullets)),
    links,
    contact: content.contact,
    channels,
    github: channels.find((c) => c.id === 'github')?.href,
    cvPage: `/${lang}/cv`,
    cvPdf: content.cvHref[lang],
    cv: opts.cv,
    email,
    form: contactFormLabels(lang),
    editor: opts.editor,
  }
}

/** How many frames hang on the wall (scripts/desk-scene/scene.py: CERTS). */
export const CERT_FRAMES = 8

/** What hangs on the wall, in README order: the certificates with a picture, and the ones still in progress (as a card that says so). */
export function wallCerts(certs: DeskCert[], max = CERT_FRAMES): DeskCert[] {
  return certs.filter((c) => (c.completed ? !!c.thumb : true)).slice(0, max)
}

/** `2025-01-06` as this language writes it. */
export function certDate(iso: string, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === 'vi' ? 'vi-VN' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`))
}
