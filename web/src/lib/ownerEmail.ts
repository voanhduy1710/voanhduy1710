/**
 * Sends a visitor's message to the owner through Resend's REST API (server only). Shared by the contact form and, on the
 * site that has it, the daily job that sends unsent messages again.
 *
 * The `Idempotency-Key` is made from the message itself: Resend sends an email with a known key only once within 24 hours,
 * also when the first call got no answer or the other caller asks.
 */
import { createHash } from 'node:crypto'
import { buildEmail, DEFAULT_CONTACT_FROM, type ContactMessage } from './contact'

export const RESEND_URL = 'https://api.resend.com/emails'
/** A hanging service must not hold the visitor's request open. */
export const EMAIL_TIMEOUT_MS = 8000

/** `unsure`: the call broke off without an answer, so the email may have gone out. */
export type EmailOutcome = { ok: boolean; log: string; status?: number; unsure?: boolean }

export function messageKey({ name, email, phone, company, message, lang }: ContactMessage): string {
  return `contact/${createHash('sha256').update(JSON.stringify([name, email, phone, company, message, lang])).digest('hex')}`
}

/** The connection was never made, so nothing can have been sent. */
const NEVER_CONNECTED = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'UND_ERR_CONNECT_TIMEOUT'])

/** Never throws. The log text holds outcome codes only. */
export async function sendOwnerEmail(apiKey: string, to: string, data: ContactMessage): Promise<EmailOutcome> {
  const email = buildEmail(data, { to, from: process.env.CONTACT_FROM?.trim() || DEFAULT_CONTACT_FROM })
  try {
    const res = await fetch(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': messageKey(data) },
      body: JSON.stringify(email),
      signal: AbortSignal.timeout(EMAIL_TIMEOUT_MS),
    })
    return res.ok ? { ok: true, log: 'ok' } : { ok: false, log: `failed (resend ${res.status})`, status: res.status }
  } catch (e) {
    const { name, cause } = e as Error & { cause?: { code?: string } }
    return { ok: false, log: name === 'TimeoutError' ? 'failed (no answer)' : 'failed (network)', unsure: !NEVER_CONNECTED.has(cause?.code ?? '') }
  }
}
