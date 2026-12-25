import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from '@/app/api/contact/route'
import { createRateLimits } from '@/lib/contact'

const RESEND_KEY = 're_test_not_a_real_key'
const SUPABASE_KEY = 'sb_secret_test_not_a_real_key'
const RESEND_URL = 'https://api.resend.com/emails'
const DB_URL = 'https://sudfxyhjksqjmarwcevp.supabase.co/rest/v1/contact_messages'
const MESSAGE = 'Hello, I would like to talk about a role. <b>bold</b> & more'
let ipCounter = 0
let logs: string[] = []

/** Each request gets its own IP unless one is given, so the module-level rate limiter does not leak between tests. */
function request(body: unknown, ip = `203.0.113.${++ipCounter}`, userAgent = 'TestAgent/1.0'): Request {
  return new Request('http://localhost/api/contact', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'http://localhost', 'x-forwarded-for': ip, 'user-agent': userAgent },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

function form(patch: Record<string, unknown> = {}) {
  return { name: 'Jane', email: 'jane@example.com', company: 'Acme', message: MESSAGE, website: '', elapsedMs: 10_000, lang: 'en', ...patch }
}

type Reply = number | 'network'
/** Fake fetch for Resend and Supabase: each answers 200 / the given status, or throws for `network`. */
function services({ resend = 200, db = 201 }: { resend?: Reply; db?: Reply } = {}) {
  const spy = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    void init
    const url = String(input)
    const reply = url === RESEND_URL ? resend : url === DB_URL ? db : 599
    if (reply === 'network') throw new Error('offline')
    return reply < 300 ? Response.json(url === RESEND_URL ? { id: 'email_1' } : {}, { status: reply }) : new Response('error', { status: reply })
  })
  vi.stubGlobal('fetch', spy)
  const callsTo = (url: string) => spy.mock.calls.filter(([u]) => String(u) === url) as unknown as [string, RequestInit][]
  return { spy, resendCalls: () => callsTo(RESEND_URL), dbCalls: () => callsTo(DB_URL) }
}

function configure({ resend = true, db = true }: { resend?: boolean; db?: boolean } = {}) {
  vi.stubEnv('RESEND_API_KEY', resend ? RESEND_KEY : '')
  vi.stubEnv('SUPABASE_SECRET_KEY', db ? SUPABASE_KEY : '')
}

beforeEach(() => {
  logs = []
  vi.spyOn(console, 'info').mockImplementation((...args: unknown[]) => void logs.push(args.join(' ')))
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => void logs.push(`ERROR ${args.join(' ')}`))
  vi.stubEnv('CONTACT_TO', '')
  vi.stubEnv('CONTACT_FROM', '')
  vi.stubEnv('SUPABASE_URL', '')
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function expectNoSecretsInLogs() {
  const all = logs.join('\n')
  for (const secret of [RESEND_KEY, SUPABASE_KEY, MESSAGE, 'jane@example.com', '912345678']) expect(all).not.toContain(secret)
}

describe('POST /api/contact: configuration', () => {
  it('503 not_configured when neither RESEND_API_KEY nor SUPABASE_SECRET_KEY is set, without any request', async () => {
    configure({ resend: false, db: false })
    const s = services()
    const res = await POST(request(form()))
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'not_configured' })
    expect(s.spy).not.toHaveBeenCalled()
  })

  it('only Resend configured: emails, skips the database', async () => {
    configure({ db: false })
    const s = services()
    const res = await POST(request(form()))
    expect(await res.json()).toEqual({ ok: true, emailed: true, saved: false })
    expect(s.dbCalls()).toHaveLength(0)
  })

  it('only Supabase configured: saves (email_sent false), skips Resend', async () => {
    configure({ resend: false })
    const s = services()
    const res = await POST(request(form()))
    expect(await res.json()).toEqual({ ok: true, emailed: false, saved: true })
    expect(s.resendCalls()).toHaveLength(0)
    expect(JSON.parse(s.dbCalls()[0][1].body as string).email_sent).toBe(false)
  })
})

describe('POST /api/contact: local test mode', () => {
  it('says test and calls nothing, but still checks the fields', async () => {
    configure({ resend: false, db: false })
    vi.stubEnv('CONTACT_TEST_MODE', '1')
    vi.stubEnv('VERCEL', '')
    const s = services()
    expect(await (await POST(request(form()))).json()).toEqual({ ok: true, test: true })
    expect((await POST(request(form({ email: '' })))).status).toBe(400)
    expect(s.spy).not.toHaveBeenCalled()
  })

  it('is ignored on Vercel and as soon as a key is set', async () => {
    vi.stubEnv('CONTACT_TEST_MODE', '1')
    vi.stubEnv('VERCEL', '1')
    configure({ resend: false, db: false })
    services()
    expect((await POST(request(form()))).status).toBe(503)
    vi.stubEnv('VERCEL', '')
    configure({ db: false })
    expect(await (await POST(request(form()))).json()).toEqual({ ok: true, emailed: true, saved: false })
  })
})

describe('POST /api/contact: guards', () => {
  it('refuses posts from another site or without an Origin', async () => {
    configure()
    const s = services()
    for (const origin of ['https://evil.example', 'null', '']) {
      const r = request(form())
      if (origin) r.headers.set('origin', origin)
      else r.headers.delete('origin')
      expect((await POST(r)).status).toBe(403)
    }
    expect(s.spy).not.toHaveBeenCalled()
  })

  it('gives up on services that never answer', async () => {
    configure()
    // The limits are the browser's own timers, which fake timers do not reach: hand out signals the test ends itself.
    const limits: AbortController[] = []
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
      limits.push(new AbortController())
      return limits[limits.length - 1].signal
    })
    const hanging = vi.fn((_: unknown, init?: RequestInit) => new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal!.reason))))
    vi.stubGlobal('fetch', hanging)
    const answer = POST(request(form()))
    await vi.waitFor(() => expect(hanging).toHaveBeenCalledTimes(1))
    limits[0].abort(new DOMException('', 'TimeoutError'))
    await vi.waitFor(() => expect(hanging).toHaveBeenCalledTimes(2))
    limits[1].abort(new DOMException('', 'TimeoutError'))
    expect((await answer).status).toBe(502)
    expect(timeout.mock.calls).toEqual([[8000], [8000]])
    expect(logs).toEqual(['ERROR contact: send_failed (email failed (no answer), save failed (db network))'])
  })
})

describe('POST /api/contact: phone number, before and after the table change', () => {
  beforeEach(() => configure())
  const PHONE = { phone: '+84 912 345 678' }

  /** Fake services whose table lacks the `phone` column and / or insists on an email, answering as PostgREST does. */
  function table({ phoneColumn, emailRequired, resend = 200 }: { phoneColumn: boolean; emailRequired: boolean; resend?: number }) {
    const stored: Record<string, unknown>[] = []
    const sent: Record<string, unknown>[] = []
    let inserts = 0
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      const body = JSON.parse(init.body as string) as Record<string, unknown>
      if (url === RESEND_URL) {
        if (resend < 300) sent.push(body)
        return Response.json({}, { status: resend })
      }
      inserts++
      if ('phone' in body && !phoneColumn) return Response.json({ code: 'PGRST204' }, { status: 400 })
      if (body.email === null && emailRequired) return Response.json({ code: '23502' }, { status: 400 })
      stored.push(body)
      return new Response(null, { status: 201 })
    }))
    return { stored, sent, inserts: () => inserts }
  }
  const post = async (patch: Record<string, unknown>) => {
    const res = await POST(request(form(patch)))
    return { status: res.status, body: await res.json() }
  }

  it('after: phone only is saved with a null email, both with both; one insert each', async () => {
    const t = table({ phoneColumn: true, emailRequired: false })
    expect((await post({ ...PHONE, email: '' })).body).toEqual({ ok: true, emailed: true, saved: true })
    expect((await post(PHONE)).body).toEqual({ ok: true, emailed: true, saved: true })
    expect(t.stored).toMatchObject([
      { email: null, phone: '+84912345678', message: MESSAGE },
      { email: 'jane@example.com', phone: '+84912345678', message: MESSAGE },
    ])
    expect(t.inserts()).toBe(2)
    expect(t.sent[0]).not.toHaveProperty('reply_to')
    expect(t.sent[1].reply_to).toBe('jane@example.com')
    expectNoSecretsInLogs()
  })

  it('before: email only is saved exactly as always, in one insert', async () => {
    const t = table({ phoneColumn: false, emailRequired: true })
    expect((await post({})).body).toEqual({ ok: true, emailed: true, saved: true })
    expect(t.stored[0]).not.toHaveProperty('phone')
    expect(t.inserts()).toBe(1)
  })

  it('before: both given: saved once, with the number above the message', async () => {
    const t = table({ phoneColumn: false, emailRequired: true })
    expect((await post(PHONE)).body).toEqual({ ok: true, emailed: true, saved: true })
    expect(t.stored).toHaveLength(1)
    expect(t.stored[0]).toMatchObject({ email: 'jane@example.com', message: `Phone: +84912345678\n\n${MESSAGE}` })
    expect(t.stored[0]).not.toHaveProperty('phone')
    expect(logs).toEqual(['contact: delivered (email ok, save ok without phone column)'])
  })

  it('before: a full message keeps every character; the number goes before the User-Agent', async () => {
    const t = table({ phoneColumn: false, emailRequired: true })
    const message = 'm'.repeat(2000)
    expect((await post({ ...PHONE, message })).body.saved).toBe(true)
    expect(t.stored[0]).toMatchObject({ message, user_agent: 'Phone: +84912345678 | TestAgent/1.0' })
  })

  it('before: phone only: the email carries it; no made-up address is stored', async () => {
    const t = table({ phoneColumn: false, emailRequired: true })
    expect(await post({ ...PHONE, email: '' })).toEqual({ status: 200, body: { ok: true, emailed: true, saved: false } })
    expect(t.stored).toHaveLength(0)
    expect(t.sent[0].text).toContain('Phone: +84912345678')
    expect(t.sent[0].text).toContain(MESSAGE)
  })

  it('before: phone only and the email fails: 502, so the visitor is told and keeps the text', async () => {
    table({ phoneColumn: false, emailRequired: true, resend: 500 })
    expect(await post({ ...PHONE, email: '' })).toEqual({ status: 502, body: { error: 'send_failed' } })
  })

  it('a real database failure is not tried twice (it could store the message twice)', async () => {
    const s = services({ db: 500 })
    expect((await post(PHONE)).body).toEqual({ ok: true, emailed: true, saved: false })
    expect(s.dbCalls()).toHaveLength(1)
  })
})

describe('POST /api/contact: email + save', () => {
  beforeEach(() => configure())

  it('both ok: emails first, then inserts the raw values with email_sent true; apikey header only', async () => {
    const s = services()
    const res = await POST(request(form()))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, emailed: true, saved: true })
    expect(s.spy.mock.calls.map(([u]) => String(u))).toEqual([RESEND_URL, DB_URL])

    const [, resendInit] = s.resendCalls()[0]
    expect((resendInit.headers as Record<string, string>).Authorization).toBe(`Bearer ${RESEND_KEY}`)
    expect(JSON.parse(resendInit.body as string)).toMatchObject({
      from: 'Portfolio <onboarding@resend.dev>',
      to: ['voanhduy1710@gmail.com'],
      subject: 'Portfolio contact: Jane (Acme)',
      reply_to: 'jane@example.com',
    })

    const [, dbInit] = s.dbCalls()[0]
    expect(dbInit.method).toBe('POST')
    expect(dbInit.headers).toEqual({ apikey: SUPABASE_KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' })
    expect(JSON.parse(dbInit.body as string)).toEqual({
      name: 'Jane',
      email: 'jane@example.com',
      company: 'Acme',
      message: MESSAGE, // stored raw, not HTML-escaped
      lang: 'en',
      user_agent: 'TestAgent/1.0',
      email_sent: true,
    })
    expect(logs).toEqual(['contact: delivered (email ok, save ok)'])
    expectNoSecretsInLogs()
  })

  it('db fails, email ok: 200 emailed only', async () => {
    services({ db: 500 })
    const res = await POST(request(form()))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, emailed: true, saved: false })
    expect(logs).toEqual(['contact: delivered (email ok, save failed (db 500))'])
  })

  it('db ok, email fails (e.g. a bad Resend key): 200 saved only, the row says email_sent false', async () => {
    const s = services({ resend: 401 })
    const res = await POST(request(form()))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, emailed: false, saved: true })
    expect(JSON.parse(s.dbCalls()[0][1].body as string).email_sent).toBe(false)
    // An error, not a note: nobody else tells the owner that a message waits in the table.
    expect(logs).toEqual(['ERROR contact: delivered (email failed (resend 401), save ok)'])
    expectNoSecretsInLogs()
  })

  it('the email carries a key made from the message, so a repeat of the same one is not sent twice', async () => {
    const s = services()
    await POST(request(form()))
    await POST(request(form()))
    await POST(request(form({ message: `${MESSAGE}!` })))
    const keys = s.resendCalls().map(([, init]) => (init.headers as Record<string, string>)['Idempotency-Key'])
    expect(keys[0]).toMatch(/^contact\/[0-9a-f]{64}$/)
    expect(keys[1]).toBe(keys[0])
    expect(keys[2]).not.toBe(keys[0])
  })

  it('both fail (HTTP or network): 502 send_failed', async () => {
    for (const replies of [{ resend: 403, db: 500 }, { resend: 'network', db: 'network' }] as const) {
      services(replies)
      const res = await POST(request(form()))
      expect(res.status).toBe(502)
      expect(await res.json()).toEqual({ error: 'send_failed' })
    }
    expect(logs).toEqual([
      'ERROR contact: send_failed (email failed (resend 403), save failed (db 500))',
      'ERROR contact: send_failed (email failed (network), save failed (db network))',
    ])
    expectNoSecretsInLogs()
  })

  it('uses CONTACT_TO, CONTACT_FROM and SUPABASE_URL (trailing slash trimmed) when set; empty company is null', async () => {
    vi.stubEnv('CONTACT_TO', 'owner@example.com')
    vi.stubEnv('CONTACT_FROM', 'Site <hi@example.com>')
    vi.stubEnv('SUPABASE_URL', 'https://other.supabase.co/')
    const s = services()
    await POST(request(form({ company: '' })))
    const sent = JSON.parse(s.resendCalls()[0][1].body as string)
    expect(sent.to).toEqual(['owner@example.com'])
    expect(sent.from).toBe('Site <hi@example.com>')
    const [dbUrl, dbInit] = s.spy.mock.calls[1] as unknown as [string, RequestInit]
    expect(dbUrl).toBe('https://other.supabase.co/rest/v1/contact_messages')
    expect(JSON.parse(dbInit.body as string).company).toBeNull()
  })

  it('a User-Agent over 400 characters is cut to the database limit of 400 (code points)', async () => {
    const s = services()
    await POST(request(form(), undefined, `Mozilla/5.0 ${'x'.repeat(438)}`))
    const ua = JSON.parse(s.dbCalls()[0][1].body as string).user_agent as string
    expect(ua).toHaveLength(400)
    expect(ua.startsWith('Mozilla/5.0 x')).toBe(true)
  })

  it('honeypot: 200 ok, nothing sent or saved', async () => {
    const s = services()
    const res = await POST(request(form({ website: 'https://spam.example' })))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    expect(s.spy).not.toHaveBeenCalled()
  })

  it('400 with the reason for too fast, too many links, bad fields and non-JSON', async () => {
    const s = services()
    const cases: [unknown, string][] = [
      [form({ elapsedMs: 500 }), 'too_fast'],
      [form({ message: 'a http://a.b b http://c.d c http://e.f' }), 'too_many_links'],
      [form({ email: 'not-an-email' }), 'bad_email'],
      [form({ phone: '12' }), 'bad_phone'],
      [form({ email: '' }), 'no_contact'],
      [form({ phone: '0912345678\n1' }), 'invalid'],
      [form({ name: 'Jane\r\nBcc: x@evil.example' }), 'invalid'],
      ['{not json', 'invalid'],
      [JSON.stringify({ ...form(), message: 'x'.repeat(20_000) }), 'invalid'],
    ]
    for (const [body, error] of cases) {
      const res = await POST(request(body))
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ error })
    }
    expect(s.spy).not.toHaveBeenCalled()
  })

  it('429 after 3 deliveries from one IP in 10 minutes; another IP still gets through', async () => {
    services()
    const ip = '198.51.100.77'
    const statuses = []
    for (let i = 0; i < 4; i++) statuses.push((await POST(request(form(), ip))).status)
    expect(statuses).toEqual([200, 200, 200, 429])
    expect((await POST(request(form()))).status).toBe(200)
  })

  it('the slot is given back only when both sides failed; a half success counts', async () => {
    const ip = '198.51.100.88'
    services({ resend: 401, db: 500 })
    for (let i = 0; i < 3; i++) expect((await POST(request(form(), ip))).status).toBe(502)
    services({ resend: 'network', db: 'network' })
    for (let i = 0; i < 3; i++) expect((await POST(request(form(), ip))).status).toBe(502)
    // Email fails but the save works: delivered, and it counts.
    services({ resend: 401 })
    const statuses = []
    for (let i = 0; i < 4; i++) statuses.push((await POST(request(form(), ip))).status)
    expect(statuses).toEqual([200, 200, 200, 429])
  })

  it('a forged first x-forwarded-for hop does not dodge the limit (the last hop is the key)', async () => {
    services()
    const statuses = []
    for (let i = 0; i < 4; i++) statuses.push((await POST(request(form(), `10.0.${i}.1, 198.51.100.99`))).status)
    expect(statuses).toEqual([200, 200, 200, 429])
  })
})

describe('daily limits', () => {
  it('counts all visitors together and takes no slot when one rule refuses', () => {
    const l = createRateLimits([{ per: 'ip', max: 2, windowMs: 1000 }, { per: 'all', max: 3, windowMs: 10_000 }])
    expect([l.take('a', 1), l.take('a', 2), l.take('a', 3), l.take('b', 4), l.take('c', 5)]).toEqual([true, true, false, true, false])
    expect(l.take('c', 1500)).toBe(false)
    expect(l.take('c', 10_100)).toBe(true)
  })
})
