import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CHAT_LIMITS, checkChat, systemPrompt } from '@/lib/chat'

const KEY = 'gemini_test_not_a_real_key'
const QUESTION = 'What does Duy work on?'
let ipCounter = 0
let logs: string[] = []

/** Each request gets its own IP unless one is given, so the module-level rate limiter does not leak between tests. */
function request(body: unknown, { ip = `198.51.100.${++ipCounter}`, origin }: { ip?: string; origin?: string } = {}): Request {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'x-forwarded-for': ip, host: 'localhost' }
  if (origin) headers.origin = origin
  return new Request('http://localhost/api/chat', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

const ask = (text = QUESTION) => ({ lang: 'en', turns: [{ role: 'user', text }] })

/** Gemini's streamGenerateContent answer as server-sent events, one event per text piece. */
function sse(pieces: string[], { failAfter }: { failAfter?: boolean } = {}): ReadableStream<Uint8Array> {
  const enc = new TextEncoder()
  const events = pieces.map((text, i) => {
    const last = i === pieces.length - 1 && !failAfter
    const chunk = {
      candidates: [{ content: { role: 'model', parts: [{ text }] }, ...(last ? { finishReason: 'STOP' } : {}), index: 0 }],
      ...(last ? { usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 } } : {}),
    }
    return enc.encode(`data: ${JSON.stringify(chunk)}\r\n\r\n`)
  })
  // One event per pull, so a failure comes after the text was read (erroring in `start` would drop queued chunks).
  return new ReadableStream({
    pull(controller) {
      const next = events.shift()
      if (next) controller.enqueue(next)
      else if (failAfter) controller.error(new Error('connection reset'))
      else controller.close()
    },
  })
}

type Upstream = { status?: number; pieces?: string[]; failAfter?: boolean; text?: string }
function gemini({ status = 200, pieces = ['Duy builds ', 'data platforms.'], failAfter, text }: Upstream = {}) {
  const spy = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    void input
    void init
    if (status !== 200) return new Response(text ?? JSON.stringify({ error: { code: status, message: 'upstream secret detail' } }), { status })
    return new Response(sse(pieces, { failAfter }), { status: 200, headers: { 'content-type': 'text/event-stream' } })
  })
  vi.stubGlobal('fetch', spy)
  return spy
}

let POST: (request: Request) => Promise<Response>

beforeEach(async () => {
  logs = []
  vi.spyOn(console, 'info').mockImplementation((...args: unknown[]) => void logs.push(args.join(' ')))
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => void logs.push(args.map(String).join(' ')))
  vi.spyOn(console, 'warn').mockImplementation((...args: unknown[]) => void logs.push(args.map(String).join(' ')))
  vi.stubEnv('CONTENT_DIR', 'tests/fixtures')
  vi.stubEnv('GEMINI_API_KEY', KEY)
  vi.stubEnv('GEMINI_MODEL', '')
  ;({ POST } = await import('@/app/api/chat/route'))
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function expectNoSecretsInLogs() {
  const all = logs.join('\n')
  for (const secret of [KEY, QUESTION, 'upstream secret detail']) expect(all).not.toContain(secret)
}

describe('POST /api/chat', () => {
  it('503 not_configured without a key, and no upstream call', async () => {
    vi.stubEnv('GEMINI_API_KEY', '')
    const spy = gemini()
    const res = await POST(request(ask()))
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'not_configured' })
    expect(spy).not.toHaveBeenCalled()
  })

  it('400 invalid when the last turn is not the visitor, over 10 turns, or over 1000 characters', async () => {
    const spy = gemini()
    const bad = [
      { lang: 'en', turns: [{ role: 'user', text: 'hi' }, { role: 'model', text: 'hello' }] },
      { lang: 'en', turns: Array.from({ length: 11 }, (_, i) => ({ role: i % 2 ? 'model' : 'user', text: 'x' })) },
      ask('a'.repeat(1001)),
      { lang: 'fr', turns: [{ role: 'user', text: 'hi' }] },
      { lang: 'en', turns: [] },
      'not json',
    ]
    for (const body of bad) {
      const res = await POST(request(body))
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ error: 'invalid' })
    }
    expect(spy).not.toHaveBeenCalled()
  })

  it('403 forbidden for a foreign Origin; same origin is fine', async () => {
    const spy = gemini()
    const res = await POST(request(ask(), { origin: 'https://evil.example' }))
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'forbidden' })
    expect(spy).not.toHaveBeenCalled()
    expect((await POST(request(ask(), { origin: 'http://localhost' }))).status).toBe(200)
  })

  it('429 rate_limited on the 11th call in a minute from one IP', async () => {
    gemini()
    for (let i = 0; i < CHAT_LIMITS.rate.max; i++) {
      const res = await POST(request(ask(), { ip: '192.0.2.7' }))
      expect(res.status).toBe(200)
      await res.text()
    }
    const res = await POST(request(ask(), { ip: '192.0.2.7' }))
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: 'rate_limited' })
  })

  it('502 upstream on a Gemini 500, after exactly one call, without the upstream text or the key', async () => {
    const spy = gemini({ status: 500 })
    const res = await POST(request(ask()))
    expect(res.status).toBe(502)
    const body = await res.text()
    expect(JSON.parse(body)).toEqual({ error: 'upstream' })
    expect(body).not.toContain('upstream secret detail')
    expect(body).not.toContain(KEY)
    expect(spy).toHaveBeenCalledTimes(1)
    expectNoSecretsInLogs()
  })

  it('streams the reply; the key travels only in x-goog-api-key', async () => {
    const spy = gemini()
    const res = await POST(request(ask()))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toMatch(/^text\/plain/)
    expect(await res.text()).toBe('Duy builds data platforms.')
    expect(spy).toHaveBeenCalledTimes(1)
    const [url, init] = spy.mock.calls[0] as [string, RequestInit]
    expect(String(url)).toContain('gemini-3.5-flash-lite:streamGenerateContent')
    expect(String(url)).not.toContain(KEY)
    expect(new Headers(init.headers).get('x-goog-api-key')).toBe(KEY)
    expect(String(init.body)).not.toContain(KEY)
    expect(String(init.body)).toContain(QUESTION)
    expectNoSecretsInLogs()
  })

  it('empty replies still count against the limit (they spend input tokens)', async () => {
    gemini({ pieces: [] })
    const ip = '203.0.113.77'
    for (let i = 0; i < 10; i++) expect((await POST(request(ask(), { ip }))).status).toBe(502)
    expect((await POST(request(ask(), { ip }))).status).toBe(429)
  })

  it('asks for the least thinking each model accepts', async () => {
    const level = async () => {
      const upstream = vi.fn(async () => new Response(sse(['ok']), { headers: { 'Content-Type': 'text/event-stream' } }))
      vi.stubGlobal('fetch', upstream)
      await (await POST(request(ask()))).text()
      const [, init] = upstream.mock.calls[0] as unknown as [string, RequestInit]
      return JSON.parse(String(init.body)).generationConfig.thinkingConfig.thinkingLevel
    }
    expect(await level()).toBe('minimal')
    vi.stubEnv('GEMINI_MODEL', 'gemini-3.8-flash') // rejects "minimal" with a 400
    expect(await level()).toBe('low')
  })

  it('GEMINI_MODEL overrides the model', async () => {
    vi.stubEnv('GEMINI_MODEL', 'gemini-test-model')
    const spy = gemini()
    await (await POST(request(ask()))).text()
    expect(String(spy.mock.calls[0][0])).toContain('gemini-test-model:streamGenerateContent')
  })

  it('an upstream error after the first text makes reading the body fail', async () => {
    gemini({ pieces: ['Duy builds '], failAfter: true })
    const res = await POST(request(ask()))
    expect(res.status).toBe(200)
    await expect(res.text()).rejects.toThrow()
    expectNoSecretsInLogs()
  })
})

describe('checkChat', () => {
  it('trims and keeps a valid conversation', () => {
    const r = checkChat({ lang: 'vi', turns: [{ role: 'user', text: '  xin chào ' }] })
    expect(r).toEqual({ ok: true, data: { lang: 'vi', turns: [{ role: 'user', text: 'xin chào' }] } })
  })
  it('rejects unknown roles, empty text and extra junk types', () => {
    expect(checkChat({ lang: 'en', turns: [{ role: 'system', text: 'x' }] }).ok).toBe(false)
    expect(checkChat({ lang: 'en', turns: [{ role: 'user', text: '   ' }] }).ok).toBe(false)
    expect(checkChat({ lang: 'en', turns: 'hi' }).ok).toBe(false)
    expect(checkChat(null).ok).toBe(false)
  })
})

describe('systemPrompt', () => {
  it('is built from the public content and limits the topic', () => {
    vi.stubEnv('CONTENT_DIR', 'tests/fixtures')
    const en = systemPrompt('en')
    expect(en).toMatch(/Vo Anh Duy|Võ Anh Duy/)
    expect(en).toMatch(/only/i)
    expect(systemPrompt('vi')).toMatch(/Vietnamese/)
  })
})
