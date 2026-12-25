import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from '@/app/api/keepalive/route'
import { messageKey } from '@/lib/ownerEmail'
import { messageOf, RESEND_LIMITS } from '@/lib/unsentMessages'

const SECRET = 'cron_test_secret'
const KEY = 'sb_secret_test_not_a_real_key'
const RESEND_KEY = 're_test_not_a_real_key'
const RESEND_URL = 'https://api.resend.com/emails'
const TABLE = 'https://sudfxyhjksqjmarwcevp.supabase.co/rest/v1/contact_messages'
const DAY = 24 * 60 * 60 * 1000
let logs: string[] = []

const call = (auth?: string) =>
  GET(new Request('http://localhost/api/keepalive', { headers: auth === undefined ? {} : { authorization: auth } }))
/** Runs the job without its real pauses. */
const run = async () => {
  const answer = call(`Bearer ${SECRET}`)
  await vi.runAllTimersAsync()
  const res = await answer
  return { status: res.status, body: await res.json() }
}

type Stored = { id: number; email_sent: boolean; created_at: string; name: string; email: string | null; phone?: string | null; company: string | null; message: string; lang: string; user_agent: string | null }
const row = (id: number, patch: Partial<Stored> = {}): Stored => ({
  id, email_sent: false, created_at: new Date(Date.now() - DAY + id).toISOString(), name: `Visitor ${id}`, email: `v${id}@example.com`, phone: null,
  company: null, message: `Message number ${id}`, lang: 'en', user_agent: null, ...patch,
})

type Send = (n: number, body: Record<string, unknown>) => Response | Promise<Response>
/** A stand-in for the table and for Resend: understands exactly the queries the job makes. */
function world(rows: Stored[], { send = () => Response.json({ id: 'e' }), patch = 'ok' }: { send?: Send; patch?: 'ok' | 'refused' | 'network' } = {}) {
  const emails: { key: string; body: Record<string, unknown> }[] = []
  const queries: string[] = []
  const spy = vi.fn(async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input)
    expect(init.signal).toBeInstanceOf(AbortSignal)
    if (url === RESEND_URL) {
      const body = JSON.parse(init.body as string) as Record<string, unknown>
      emails.push({ key: (init.headers as Record<string, string>)['Idempotency-Key'], body })
      return send(emails.length, body)
    }
    expect(url.startsWith(`${TABLE}?`)).toBe(true)
    expect((init.headers as Record<string, string>).apikey).toBe(KEY)
    const q = new URL(url).searchParams
    const method = init.method ?? 'GET'
    queries.push(method)
    const wanted = q.get('email_sent') === 'is.true'
    const [op, at] = /^(gte|lt)\.(.+)$/.exec(q.get('created_at') ?? '')?.slice(1) ?? []
    const found = rows.filter((r) => r.email_sent === wanted && (!q.get('id') || q.get('id') === `eq.${r.id}`) && (op !== 'gte' || r.created_at >= at) && (op !== 'lt' || r.created_at < at))
    if (method === 'HEAD') return new Response(null, { headers: { 'content-range': `*/${found.length}` } })
    if (method === 'PATCH') {
      if (patch === 'network') throw new Error('offline')
      if (patch === 'refused') return new Response('permission denied', { status: 403 })
      for (const r of found) r.email_sent = (JSON.parse(init.body as string) as Stored).email_sent
      return Response.json(found.map(({ id }) => ({ id })))
    }
    expect(q.get('order')).toBe('created_at.asc')
    return Response.json([...found].sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(0, Number(q.get('limit'))))
  })
  vi.stubGlobal('fetch', spy)
  return { rows, emails, queries, spy, to: () => emails.map((e) => e.body.reply_to) }
}

beforeEach(() => {
  logs = []
  vi.useFakeTimers({ now: new Date('2026-12-25T03:00:00Z') })
  vi.spyOn(console, 'info').mockImplementation((...args: unknown[]) => void logs.push(args.join(' ')))
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => void logs.push(`ERROR ${args.join(' ')}`))
  vi.stubEnv('CRON_SECRET', SECRET)
  vi.stubEnv('SUPABASE_SECRET_KEY', KEY)
  vi.stubEnv('SUPABASE_URL', '')
  vi.stubEnv('RESEND_API_KEY', RESEND_KEY)
  vi.stubEnv('CONTACT_TO', 'inbox@example.com')
  vi.stubEnv('CONTACT_FROM', '')
  vi.stubEnv('VERCEL_ENV', 'production')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('GET /api/keepalive: access', () => {
  it('401 without CRON_SECRET configured, even with a header; nothing fetched', async () => {
    vi.stubEnv('CRON_SECRET', '')
    const spy = vi.fn()
    vi.stubGlobal('fetch', spy)
    for (const auth of [undefined, 'Bearer ', 'Bearer undefined']) expect((await call(auth)).status).toBe(401)
    expect(spy).not.toHaveBeenCalled()
  })

  it('401 for a missing or wrong bearer token', async () => {
    const spy = vi.fn()
    vi.stubGlobal('fetch', spy)
    for (const auth of [undefined, 'Bearer wrong', SECRET, `Bearer ${SECRET}x`]) {
      const res = await call(auth)
      expect(res.status).toBe(401)
      expect(await res.json()).toEqual({ error: 'unauthorized' })
    }
    expect(spy).not.toHaveBeenCalled()
  })

  it('503 not_configured without SUPABASE_SECRET_KEY', async () => {
    vi.stubEnv('SUPABASE_SECRET_KEY', '')
    expect((await call(`Bearer ${SECRET}`)).status).toBe(503)
  })

  it('502 when Supabase answers an error or is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('paused', { status: 540 })))
    expect((await run()).status).toBe(502)
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('offline'))))
    expect(await run()).toEqual({ status: 502, body: { error: 'supabase_failed', sent: 0, uncertain: 0 } })
    expect(logs).toEqual([
      'ERROR keepalive: supabase_failed (sent 0, uncertain 0, first failure: db 540)',
      'ERROR keepalive: supabase_failed (sent 0, uncertain 0, first failure: db network)',
    ])
  })
})

describe('GET /api/keepalive: unsent messages', () => {
  it('nothing waits: 200, no email, a plain note in the log; the table was read, so the project stays awake', async () => {
    const w = world([row(1, { email_sent: true })])
    expect(await run()).toEqual({ status: 200, body: { ok: true, sent: 0, unsent: 0, tooOld: 0, uncertain: 0 } })
    expect(w.emails).toHaveLength(0)
    expect(w.queries).toContain('GET')
    expect(logs).toEqual(['keepalive: sent 0, still unsent 0 (older than 7 days: 0), uncertain 0'])
  })

  it('sends what waits, with the same key and text as the form, and never again', async () => {
    const w = world([row(1, { phone: '+84912345678', company: 'Acme' }), row(2, { email: null, phone: '0912345678' }), row(3, { email_sent: true })])
    expect((await run()).body).toEqual({ ok: true, sent: 2, unsent: 0, tooOld: 0, uncertain: 0 })
    expect(w.emails[0].body).toMatchObject({ to: ['inbox@example.com'], subject: 'Portfolio contact: Visitor 1 (Acme)', reply_to: 'v1@example.com' })
    expect(w.emails[0].key).toBe(messageKey({ name: 'Visitor 1', email: 'v1@example.com', phone: '+84912345678', company: 'Acme', message: 'Message number 1', lang: 'en' }))
    expect(w.emails[1].body).not.toHaveProperty('reply_to')
    expect((await run()).body).toMatchObject({ sent: 0, unsent: 0 })
    expect(w.emails).toHaveLength(2)
    const all = logs.join('\n')
    for (const secret of [KEY, SECRET, RESEND_KEY, 'Visitor', 'example.com', 'Message number']) expect(all).not.toContain(secret)
  })

  it('two runs at the same time send each message once', async () => {
    const w = world([1, 2, 3].map((n) => row(n)))
    await Promise.all([run(), run()])
    expect([...w.to()].sort()).toEqual(['v1@example.com', 'v2@example.com', 'v3@example.com'])
  })

  it('at most 10 per run, oldest first; the answer and the log say how many still wait', async () => {
    const w = world(Array.from({ length: 13 }, (_, i) => row(13 - i)))
    expect((await run()).body).toEqual({ ok: true, sent: 10, unsent: 3, tooOld: 0, uncertain: 0 })
    expect(w.to()).toEqual(Array.from({ length: 10 }, (_, i) => `v${i + 1}@example.com`))
    expect(logs).toEqual(['ERROR keepalive: sent 10, still unsent 3 (older than 7 days: 0), uncertain 0'])
    expect((await run()).body).toMatchObject({ sent: 3, unsent: 0 })
  })

  it('leaves rows older than 7 days alone, but counts them', async () => {
    const w = world([row(1, { created_at: new Date(Date.now() - RESEND_LIMITS.maxAgeMs - 1000).toISOString() }), row(2, { created_at: new Date(Date.now() - RESEND_LIMITS.maxAgeMs + 60_000).toISOString() })])
    expect((await run()).body).toEqual({ ok: true, sent: 1, unsent: 1, tooOld: 1, uncertain: 0 })
    expect(w.to()).toEqual(['v2@example.com'])
  })

  it.each([401, 429, 500])('Resend answers %i: the row waits for the next day and the run stops', async (status) => {
    const w = world([row(1), row(2)], { send: () => new Response('no', { status }) })
    expect((await run()).body).toEqual({ ok: true, sent: 0, unsent: 2, tooOld: 0, uncertain: 0 })
    expect(w.emails).toHaveLength(1)
    expect(logs).toEqual([`ERROR keepalive: sent 0, still unsent 2 (older than 7 days: 0), uncertain 0, first failure: failed (resend ${status})`])
  })

  it('one message Resend does not accept does not hold up the others', async () => {
    const w = world([row(1), row(2)], { send: (n) => (n === 1 ? new Response('bad', { status: 422 }) : Response.json({})) })
    expect((await run()).body).toMatchObject({ sent: 1, unsent: 1 })
    expect(w.rows.map((r) => r.email_sent)).toEqual([false, true])
  })

  it('a broken connection: one more try with the same key; still unsure = not tried again, and reported', async () => {
    const lost = () => Promise.reject(new Error('socket hang up'))
    let w = world([row(1)], { send: (n) => (n === 1 ? lost() : Response.json({})) })
    expect((await run()).body).toMatchObject({ sent: 1, unsent: 0, uncertain: 0 })
    expect(w.emails[1].key).toBe(w.emails[0].key)

    w = world([row(1), row(2)], { send: lost })
    expect((await run()).body).toEqual({ ok: true, sent: 0, unsent: 1, tooOld: 0, uncertain: 1 })
    expect(w.emails).toHaveLength(2)
    expect(w.rows.map((r) => r.email_sent)).toEqual([true, false])
    expect(logs.at(-1)).toMatch(/^ERROR .*uncertain 1/)
  })

  it('Resend knows the key already (409): it went out earlier, so it counts as sent', async () => {
    const w = world([row(1)], { send: () => new Response('used key', { status: 409 }) })
    expect((await run()).body).toMatchObject({ sent: 1, unsent: 0, uncertain: 0 })
    expect(w.emails).toHaveLength(1)
  })

  it.each(['refused', 'network'] as const)('a table that does not let the row be marked (%s): nothing is sent', async (patch) => {
    const w = world([row(1)], { patch })
    expect((await run()).body).toMatchObject({ sent: 0, unsent: 1 })
    expect(w.emails).toHaveLength(0)
    expect(logs[0]).toContain('first failure: row not claimed')
  })

  it.each([
    ['without a Resend key', { RESEND_API_KEY: '' }],
    ['on a preview', { VERCEL_ENV: 'preview' }],
    ['on a local machine', { VERCEL_ENV: '' }],
  ])('%s it only counts', async (_, env) => {
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
    const w = world([row(1)])
    expect((await run()).body).toEqual({ ok: true, sent: 0, unsent: 1, tooOld: 0, uncertain: 0 })
    expect(w.emails).toHaveLength(0)
    expect(w.queries).toEqual(['HEAD', 'HEAD'])
  })
})

describe('a row of a table without the phone column', () => {
  const plain = { id: 1, name: 'Jane', email: 'j@example.com', company: 'Acme', message: 'Hello there', lang: 'en' as const, user_agent: 'UA' }
  const sent = { name: 'Jane', email: 'j@example.com', phone: '+84912345678', company: 'Acme', message: 'Hello there', lang: 'en' }

  it('gives the message as the form sent it, so its key is the same', () => {
    expect(messageOf({ ...plain, message: 'Phone: +84912345678\n\nHello there' })).toEqual(sent)
    expect(messageOf({ ...plain, company: 'Acme · Phone: +84912345678' })).toEqual(sent)
    expect(messageOf({ ...plain, company: 'Phone: +84912345678' })).toEqual({ ...sent, company: '' })
    expect(messageOf({ ...plain, user_agent: 'Phone: +84912345678 | UA' })).toEqual(sent)
    expect(messageOf(plain)).toEqual({ ...sent, phone: '' })
  })

  it('leaves the text alone when the table has the column', () => {
    expect(messageOf({ ...plain, phone: null, message: 'Phone: +84912345678\n\nHello there' })).toMatchObject({ phone: '', message: 'Phone: +84912345678\n\nHello there' })
  })
})
