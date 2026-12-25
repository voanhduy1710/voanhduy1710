/**
 * Sends contact messages again whose email did not go out (`email_sent = false` in `public.contact_messages`). Used by the
 * daily job (/api/keepalive). Both portfolio sites save to that table, so this covers both forms.
 *
 * Never twice:
 *   - a row is claimed first: one PATCH sets `email_sent` to true only where it is still false and gives the row back.
 *     Two runs at the same time cannot both get it, and a table that refuses the change sends nothing at all;
 *   - the claim is only taken back when Resend clearly refused the email. After a broken connection the email may have gone
 *     out: one more try with the same key (Resend sends a known key once within 24 hours), then the row stays claimed and
 *     is logged as uncertain, for the owner to look at in Resend.
 * Limits: rows of the last 7 days, 10 per run, oldest first. Older ones are only counted.
 */
import { DEFAULT_CONTACT_TO, type ContactMessage } from './contact'
import { sendOwnerEmail, type EmailOutcome } from './ownerEmail'

export const RESEND_LIMITS = {
  maxAgeMs: 7 * 24 * 60 * 60 * 1000,
  perRun: 10,
  /** Resend takes a few requests a second. */
  pauseMs: 600,
  /** No new row after this: with every call at its own limit, a run still ends within the route's 60 seconds. */
  startWithinMs: 15_000,
} as const

const DB_TIMEOUT_MS = 8000

type Row = {
  id: string | number
  name: string
  email: string | null
  /** Missing in a table without the column (db/2026-12-contact-phone.sql). */
  phone?: string | null
  company: string | null
  message: string
  lang: 'en' | 'vi'
  user_agent: string | null
}

export type UnsentReport = {
  /** Emails that went out in this run. */
  sent: number
  /** Rows that still wait, the old ones included. Missing when they could not be counted. */
  unsent?: number
  /** Of those, rows older than 7 days: never sent by the job. */
  tooOld?: number
  /** Rows of this run whose email may or may not have gone out. They are not tried again. */
  uncertain: number
  /** Outcome code of the first failure, for the log. */
  failure?: string
}

/** The message as the form sent it. Without the `phone` column the contact routes write the number elsewhere in the row. */
export function messageOf(row: Row): ContactMessage {
  const m = { name: row.name, email: row.email ?? '', phone: row.phone ?? '', company: row.company ?? '', message: row.message, lang: row.lang }
  if (row.phone !== undefined) return m
  const above = /^Phone: (\+?\d{8,15})\n\n([^]*)$/.exec(m.message)
  if (above) return { ...m, phone: above[1], message: above[2] }
  const beside = /^(?:([^]*) · )?Phone: (\+?\d{8,15})$/.exec(m.company)
  if (beside) return { ...m, phone: beside[2], company: beside[1] ?? '' }
  const agent = /^Phone: (\+?\d{8,15}) \| /.exec(row.user_agent ?? '')
  return agent ? { ...m, phone: agent[1] } : m
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Never throws. `resendKey` undefined = count only, change nothing. When the table cannot be read, `unsent` is missing and
 * `failure` says why.
 */
export async function sendUnsent(base: string, dbKey: string, resendKey: string | undefined, now = Date.now()): Promise<UnsentReport> {
  const started = Date.now()
  const table = `${base}/rest/v1/contact_messages`
  const call = (query: string, init: RequestInit = {}) =>
    fetch(`${table}?${query}`, {
      ...init,
      headers: { apikey: dbKey, ...init.headers },
      signal: AbortSignal.timeout(DB_TIMEOUT_MS),
    })
  const since = encodeURIComponent(new Date(now - RESEND_LIMITS.maxAgeMs).toISOString())

  const report: UnsentReport = { sent: 0, uncertain: 0 }
  const fail = (code: string) => void (report.failure ??= code)

  const count = async (filter: string): Promise<number | undefined> => {
    try {
      const res = await call(`select=id&email_sent=is.false${filter}`, { method: 'HEAD', headers: { Prefer: 'count=exact' } })
      const total = /\/(\d+)$/.exec(res.headers.get('content-range') ?? '')?.[1]
      if (res.ok && total !== undefined) return Number(total)
      fail(`db ${res.status}`)
    } catch {
      fail('db network')
    }
  }
  const waiting = async (): Promise<Row[]> => {
    try {
      const res = await call(`select=*&email_sent=is.false&created_at=gte.${since}&order=created_at.asc&limit=${RESEND_LIMITS.perRun}`)
      if (res.ok) return (await res.json()) as Row[]
      fail(`db ${res.status}`)
    } catch {
      fail('db network')
    }
    return []
  }
  /** Sets `email_sent`; true when the row was changed by this call. */
  const mark = async (id: Row['id'], sent: boolean): Promise<boolean> => {
    try {
      const res = await call(`id=eq.${encodeURIComponent(id)}&email_sent=is.${!sent}&select=id`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
        body: JSON.stringify({ email_sent: sent }),
      })
      const rows: unknown = res.ok ? await res.json() : []
      return Array.isArray(rows) && rows.length === 1
    } catch {
      return false
    }
  }

  if (resendKey) {
    const to = process.env.CONTACT_TO?.trim() || DEFAULT_CONTACT_TO
    for (const [i, row] of (await waiting()).entries()) {
      if (Date.now() - started > RESEND_LIMITS.startWithinMs) break
      if (i > 0) await pause(RESEND_LIMITS.pauseMs)
      if (!(await mark(row.id, true))) {
        fail('row not claimed')
        continue
      }
      const message = messageOf(row)
      let out: EmailOutcome = await sendOwnerEmail(resendKey, to, message)
      if (out.unsure) out = await sendOwnerEmail(resendKey, to, message).then((again) => (again.ok || again.status === 409 ? again : { ...again, unsure: true }))
      // 409: Resend already has an email with this key, so it went out earlier.
      if (out.ok || out.status === 409) {
        report.sent++
        continue
      }
      fail(out.log)
      // A row that cannot be given back stays claimed: it counts as uncertain, never as sent.
      if (out.unsure || !(await mark(row.id, false))) report.uncertain++
      // A refused key, a used-up quota or a service that is down: the next rows would fail too.
      const s = out.status ?? 0
      if (s === 0 || s === 401 || s === 403 || s === 429 || s >= 500) break
    }
  }

  const [unsent, tooOld] = await Promise.all([count(''), count(`&created_at=lt.${since}`)])
  return { ...report, unsent, tooOld }
}
