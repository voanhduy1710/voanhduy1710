/**
 * `GET /api/keepalive`: the daily job, called once a day by Vercel Cron (see vercel.json). It sends contact messages again
 * whose email did not go out (lib/unsentMessages.ts: last 7 days, at most 10 per run, never twice), and its queries keep the
 * free Supabase project from being paused for inactivity. Requires `Authorization: Bearer $CRON_SECRET` (Vercel sends it automatically when the
 * project has CRON_SECRET set); without CRON_SECRET configured every call is refused.
 *
 * Only the live deployment (`VERCEL_ENV=production`) with a `RESEND_API_KEY` sends and changes rows; anywhere else the job
 * only counts.
 *
 * Answers: 200 `{ok:true, sent, unsent, tooOld, uncertain}` (numbers only, no data of the rows): `unsent` = how many still
 * wait, `tooOld` = those of them older than 7 days, `uncertain` = rows of this run whose email may or may not have gone out
 * (not tried again; look at Resend's list of emails); 401 `unauthorized`; 503 `not_configured` (no SUPABASE_SECRET_KEY);
 * 502 `supabase_failed`. The log says the same, as an error while anything is unsent or uncertain, and never holds a key.
 */
import { createHash, timingSafeEqual } from 'node:crypto'
import { supabaseBaseUrl } from '@/lib/supabase'
import { sendUnsent } from '@/lib/unsentMessages'

/** Seconds; sending 10 emails takes longer than a normal request. */
export const maxDuration = 60

function reply(status: number, body: Record<string, unknown>, outcome: string, log: 'info' | 'error' = 'info'): Response {
  console[log](`keepalive: ${outcome}`)
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

const sha256 = (s: string) => createHash('sha256').update(s).digest()

/**
 * Constant-time comparison of the Authorization header with `Bearer <secret>`. Both sides are hashed first, so the
 * compared buffers always have the same length and the time taken does not reveal the secret's length.
 */
function authorized(header: string | null, secret: string): boolean {
  return timingSafeEqual(sha256(header ?? ''), sha256(`Bearer ${secret}`))
}

export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET?.trim()
  if (!secret || !authorized(request.headers.get('authorization'), secret)) {
    return reply(401, { error: 'unauthorized' }, secret ? 'unauthorized' : 'unauthorized (CRON_SECRET not set)')
  }
  const key = process.env.SUPABASE_SECRET_KEY?.trim()
  if (!key) return reply(503, { error: 'not_configured' }, 'not_configured')

  const live = process.env.VERCEL_ENV === 'production'
  const { sent, unsent, tooOld, uncertain, failure } = await sendUnsent(supabaseBaseUrl(), key, live ? process.env.RESEND_API_KEY?.trim() || undefined : undefined)
  const why = failure ? `, first failure: ${failure}` : ''
  if (unsent === undefined || tooOld === undefined) {
    return reply(502, { error: 'supabase_failed', sent, uncertain }, `supabase_failed (sent ${sent}, uncertain ${uncertain}${why})`, 'error')
  }
  const outcome = `sent ${sent}, still unsent ${unsent} (older than 7 days: ${tooOld}), uncertain ${uncertain}${why}`
  return reply(200, { ok: true, sent, unsent, tooOld, uncertain }, outcome, unsent > 0 || uncertain > 0 ? 'error' : 'info')
}
