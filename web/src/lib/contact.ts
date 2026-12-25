/**
 * Contact form: the pure checks behind `POST /api/contact` (no I/O here, so all of it is unit-tested).
 *
 * Spam layers, in the order the route applies them:
 *   1. honeypot: a hidden `website` field that people never fill; a filled one is answered "ok" but not sent;
 *   2. time trap: `elapsedMs` (how long the form was open, measured on the visitor's own monotonic clock, so a skewed
 *      system clock does not matter) must be at least 3 s; there is no upper limit, a tab may stay open for days;
 *   3. content checks: field lengths, an email address or a phone number (either is enough, a filled one must be valid),
 *      at most 2 links, no CR/LF in one-line fields;
 *   4. rate limits: per client IP and for everyone together (`CONTACT_RATE_RULES`; best effort, see `createRateLimiter`).
 * The route also refuses posts that do not come from a page of this site (lib/origin.ts) and asks Vercel BotID (lib/botCheck.ts).
 */

export const CONTACT_LIMITS = {
  name: 100,
  company: 120,
  email: 254,
  /** As typed; `tidyPhone` leaves at most a `+` and 15 digits. */
  phone: 40,
  phoneDigitsMin: 8,
  phoneDigitsMax: 15,
  messageMin: 10,
  messageMax: 2000,
  maxLinks: 2,
  minFillMs: 3000,
} as const

export const RATE_LIMIT = { max: 3, windowMs: 10 * 60 * 1000 } as const
const DAY = 24 * 60 * 60 * 1000
/** Every rule must allow a send. `all` counts every visitor together. */
export const CONTACT_RATE_RULES: RateRule[] = [
  { per: 'ip', ...RATE_LIMIT },
  { per: 'ip', max: 6, windowMs: DAY },
  { per: 'all', max: 40, windowMs: DAY },
]

export type ContactMessage = {
  name: string
  /** Empty when only a phone number was left. */
  email: string
  /** Tidied (`+84912345678`), or empty when only an email was left. */
  phone: string
  company: string
  message: string
  lang: 'en' | 'vi'
}

/** What is wrong with the email / phone pair: neither given, or a filled one that is not valid. */
export type ReachError = 'no_contact' | 'bad_email' | 'bad_phone'

export type ContactError = 'invalid' | ReachError | 'too_fast' | 'too_many_links'

export type ContactCheck =
  | { kind: 'send'; data: ContactMessage }
  /** The honeypot was filled: answer as if it was sent, but send nothing. */
  | { kind: 'honeypot' }
  | { kind: 'reject'; error: ContactError }

/** Simple RFC-ish address check: one `@`, no spaces or brackets, a dot in the domain, a 2+ letter TLD. */
const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:".]+(\.[^\s@<>()[\]\\,;:".]+)*\.[^\s@<>()[\]\\,;:".]{2,}$/
/** C0 controls except tab and line feed, plus DEL and the C1 range. */
const CONTROL = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g
const LINK = /\bhttps?:\/\/(?:www\.)?|\bwww\./gi

/** Removes control characters (keeping tab and newline; CRLF / CR become LF). */
export function stripControl(s: string): string {
  return s.replace(/\r\n?/g, '\n').replace(CONTROL, '')
}

/** How many links (`http://`, `https://`, `www.`, or `https://www.` as one) a text contains. */
export function countLinks(s: string): number {
  return s.match(LINK)?.length ?? 0
}

/**
 * Length in Unicode code points, as Postgres `char_length` counts (an emoji is 1, not the 2 UTF-16 units of
 * `.length`), so the limits here match the database's checks exactly.
 */
export function charLength(s: string): number {
  return [...s].length
}

export function isEmail(s: string): boolean {
  return s.length <= CONTACT_LIMITS.email && EMAIL.test(s)
}

/**
 * A phone number as it is sent and stored: digits with at most a `+` in front. Spaces, dots, dashes and brackets may be
 * typed; the `(0)` of `+84 (0)912…` is not dialled after a country code, so it is dropped. Undefined when it is not a
 * number of 8 to 15 digits (15 is the longest international number, ITU E.164).
 */
export function tidyPhone(s: string): string | undefined {
  if (s.length > CONTACT_LIMITS.phone) return undefined
  const t = (/^[\s(]*\+/.test(s) ? s.replace('(0)', '') : s).replace(/[ \t\u00a0.()\-\u2010-\u2013]/g, '')
  const digits = /^\+?(\d+)$/.exec(t)?.[1].length ?? 0
  return digits >= CONTACT_LIMITS.phoneDigitsMin && digits <= CONTACT_LIMITS.phoneDigitsMax ? t : undefined
}

/** Everything wrong with the two ways to answer the visitor, email first; the form and the server share it. */
export function reachErrors(email: string, phone: string): ReachError[] {
  const e = email.trim()
  const p = phone.trim()
  if (!e && !p) return ['no_contact']
  const errors: ReachError[] = []
  if (e && !isEmail(e)) errors.push('bad_email')
  if (p && !tidyPhone(p)) errors.push('bad_phone')
  return errors
}

/** A one-line field: undefined if it is not a string or carries CR / LF (header injection). */
function oneLine(v: unknown): string | undefined {
  if (v === undefined || v === null) return ''
  if (typeof v !== 'string' || /[\r\n]/.test(v)) return undefined
  return stripControl(v).trim()
}

/** Checks a parsed JSON body. */
export function checkContact(body: unknown): ContactCheck {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { kind: 'reject', error: 'invalid' }
  const b = body as Record<string, unknown>

  if (typeof b.website === 'string' ? b.website.trim() !== '' : b.website != null) return { kind: 'honeypot' }

  const age = typeof b.elapsedMs === 'number' ? b.elapsedMs : Number.NaN
  if (!Number.isFinite(age)) return { kind: 'reject', error: 'invalid' }
  if (age < CONTACT_LIMITS.minFillMs) return { kind: 'reject', error: 'too_fast' }

  const name = oneLine(b.name)
  const email = oneLine(b.email)
  const phone = oneLine(b.phone)
  const company = oneLine(b.company)
  const message = typeof b.message === 'string' ? stripControl(b.message).trim() : undefined
  if (name === undefined || email === undefined || phone === undefined || company === undefined || message === undefined) {
    return { kind: 'reject', error: 'invalid' }
  }
  if (name === '' || charLength(name) > CONTACT_LIMITS.name) return { kind: 'reject', error: 'invalid' }
  if (charLength(company) > CONTACT_LIMITS.company) return { kind: 'reject', error: 'invalid' }
  const [reachError] = reachErrors(email, phone)
  if (reachError) return { kind: 'reject', error: reachError }
  const messageLength = charLength(message)
  if (messageLength < CONTACT_LIMITS.messageMin || messageLength > CONTACT_LIMITS.messageMax) {
    return { kind: 'reject', error: 'invalid' }
  }
  if (countLinks(message) > CONTACT_LIMITS.maxLinks) return { kind: 'reject', error: 'too_many_links' }

  const lang = b.lang === 'vi' ? 'vi' : 'en'
  return { kind: 'send', data: { name, email, phone: tidyPhone(phone) ?? '', company, message, lang } }
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

export const DEFAULT_CONTACT_TO = 'voanhduy1710@gmail.com'
export const DEFAULT_CONTACT_FROM = 'Portfolio <onboarding@resend.dev>'

/** The JSON body for Resend's `POST /emails`. Every visitor value in the HTML part is escaped. No email, no `reply_to`. */
export function buildEmail(m: ContactMessage, opts: { to: string; from: string }) {
  const subject = `Portfolio contact: ${m.name}${m.company ? ` (${m.company})` : ''}`
  const rows: [string, string][] = [
    ['Name', m.name],
    ['Email', m.email || '-'],
    ['Phone', m.phone || '-'],
    ['Company', m.company || '-'],
    ['Page language', m.lang],
  ]
  const text = `${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${m.message}\n`
  const cell = (k: string, v: string) =>
    k === 'Phone' && m.phone ? `<a href="tel:${escapeHtml(m.phone)}">${escapeHtml(v)}</a>` : escapeHtml(v)
  const html =
    `<table cellpadding="4" style="border-collapse:collapse;font-family:sans-serif;font-size:14px">` +
    rows.map(([k, v]) => `<tr><th align="left">${escapeHtml(k)}</th><td>${cell(k, v)}</td></tr>`).join('') +
    `</table><p style="font-family:sans-serif;font-size:14px;white-space:pre-wrap">${escapeHtml(m.message)}</p>`
  return { from: opts.from, to: [opts.to], subject, text, html, ...(m.email ? { reply_to: m.email } : {}) }
}

/**
 * The client's IP for the rate limit, from headers a client cannot forge behind Vercel: `x-vercel-forwarded-for`
 * (set by Vercel's edge), then `x-real-ip`, then the LAST `x-forwarded-for` hop (the one the nearest proxy appended;
 * earlier hops are whatever the client sent), else `unknown`. Without a trusted proxy in front (e.g. a bare
 * `next start`), every one of these headers comes from the client, so the limit is only reliable on Vercel.
 */
export function clientIp(headers: Headers): string {
  const first = (name: string) => headers.get(name)?.split(',')[0]?.trim()
  const lastForwarded = headers.get('x-forwarded-for')?.split(',').map((h) => h.trim()).filter(Boolean).pop()
  return first('x-vercel-forwarded-for') || first('x-real-ip') || lastForwarded || 'unknown'
}

/**
 * Sliding-window rate limit kept in memory. Best effort: each server instance (each warm serverless function on
 * Vercel) has its own window, and a cold start empties it, so the real limit across instances can be higher.
 */
export function createRateLimiter({ max, windowMs }: { max: number; windowMs: number } = RATE_LIMIT) {
  const hits = new Map<string, number[]>()
  return {
    /**
     * Reserves a send for `key` at `now` and returns true, or returns false (nothing recorded) if over the limit.
     * Reserving before the send keeps parallel requests from all slipping under the limit; a send that then fails
     * gives its slot back with `refund`.
     */
    take(key: string, now: number): boolean {
      // Drop keys whose window has passed, so the map does not grow with every visitor.
      for (const [k, times] of hits) if (times[times.length - 1] <= now - windowMs) hits.delete(k)
      const recent = (hits.get(key) ?? []).filter((t) => t > now - windowMs)
      if (recent.length >= max) {
        hits.set(key, recent)
        return false
      }
      recent.push(now)
      hits.set(key, recent)
      return true
    },
    /** Gives back the slot `take(key, at)` reserved (for a send that failed), so failures do not count. */
    refund(key: string, at: number): void {
      const times = hits.get(key)
      const i = times?.lastIndexOf(at) ?? -1
      if (!times || i < 0) return
      times.splice(i, 1)
      if (times.length === 0) hits.delete(key)
    },
  }
}

export type RateRule = { per: 'ip' | 'all'; max: number; windowMs: number }

/** Several sliding windows checked together: a request takes a slot in all of them or in none. */
export function createRateLimits(rules: readonly RateRule[]) {
  const windows = rules.map((r) => ({ key: (ip: string) => (r.per === 'ip' ? ip : '*'), limiter: createRateLimiter(r) }))
  const refund = (ip: string, at: number, upTo = windows.length) => windows.slice(0, upTo).forEach((w) => w.limiter.refund(w.key(ip), at))
  return {
    take(ip: string, now: number): boolean {
      for (const [i, w] of windows.entries()) {
        if (w.limiter.take(w.key(ip), now)) continue
        refund(ip, now, i)
        return false
      }
      return true
    },
    refund: (ip: string, at: number) => refund(ip, at),
  }
}
