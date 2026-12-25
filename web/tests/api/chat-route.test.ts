import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CHAT_LIMITS, checkChat, systemPrompt } from '@/lib/chat'
import { createRateLimits } from '@/lib/contact'

const KEY = 'gemini_test_not_a_real_key'
const QUESTION = 'What does Duy work on?'
let ipCounter = 0
let logs: string[] = []

/** Each request gets its own IP unless one is given, so the module-level rate limiter does not leak between tests. */
function request(body: unknown, { ip = `198.51.100.${++ipCounter}`, origin = 'http://localhost' }: { ip?: string; origin?: string } = {}): Request {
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
function sse(pieces: string[], { failAfter, finish = 'STOP' }: { failAfter?: boolean; finish?: string } = {}): ReadableStream<Uint8Array> {
  const enc = new TextEncoder()
  const events = pieces.map((text, i) => {
    const last = i === pieces.length - 1 && !failAfter
    const chunk = {
      candidates: [{ content: { role: 'model', parts: [{ text }] }, ...(last ? { finishReason: finish } : {}), index: 0 }],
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

type Upstream = { status?: number; pieces?: string[]; failAfter?: boolean; finish?: string; text?: string }
function gemini({ status = 200, pieces = ['Duy builds ', 'data platforms.'], failAfter, finish, text }: Upstream = {}) {
  const spy = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    void input
    void init
    if (status !== 200) return new Response(text ?? JSON.stringify({ error: { code: status, message: 'upstream secret detail' } }), { status })
    return new Response(sse(pieces, { failAfter, finish }), { status: 200, headers: { 'content-type': 'text/event-stream' } })
  })
  vi.stubGlobal('fetch', spy)
  return spy
}

let POST: (request: Request) => Promise<Response>

beforeEach(async () => {
  logs = []
  vi.spyOn(console, 'info').mockImplementation((...args: unknown[]) => void logs.push(args.join(' ')))
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => void logs.push(`ERROR ${args.map(String).join(' ')}`))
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

  it('403 forbidden for a foreign or missing Origin; same origin is fine', async () => {
    const none = request(ask())
    none.headers.delete('origin')
    expect((await POST(none)).status).toBe(403)
    const spy = gemini()
    const res = await POST(request(ask(), { origin: 'https://evil.example' }))
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'forbidden' })
    expect(spy).not.toHaveBeenCalled()
    expect((await POST(request(ask(), { origin: 'http://localhost' }))).status).toBe(200)
  })

  it('429 rate_limited on the 11th call in a minute from one IP', async () => {
    gemini()
    for (let i = 0; i < CHAT_LIMITS.rates[0].max; i++) {
      const res = await POST(request(ask(), { ip: '192.0.2.7' }))
      expect(res.status).toBe(200)
      await res.text()
    }
    const res = await POST(request(ask(), { ip: '192.0.2.7' }))
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: 'rate_limited' })
  })

  it('a day has a cap per visitor and one for everybody together', () => {
    const day = 24 * 60 * 60 * 1000
    expect(CHAT_LIMITS.rates).toContainEqual({ per: 'ip', max: 40, windowMs: day })
    expect(CHAT_LIMITS.rates).toContainEqual({ per: 'all', max: 300, windowMs: day })
    const limits = createRateLimits(CHAT_LIMITS.rates)
    // One visitor, one question every 2 minutes: the 41st is refused although no minute was busy.
    for (let i = 0; i < 40; i++) expect(limits.take('a', i * 120_000)).toBe(true)
    expect(limits.take('a', 40 * 120_000)).toBe(false)
    // Many visitors: 260 more questions fit, then nobody gets one until the day has passed.
    for (let i = 0; i < 260; i++) expect(limits.take(`v${i}`, 5_000_000)).toBe(true)
    expect(limits.take('new', 5_000_000)).toBe(false)
    expect(limits.take('new', 5_000_000 + day)).toBe(true)
  })

  describe('gives up on an answer that takes too long', () => {
    /** The time limit, ended by the test. */
    function limit() {
      const c = new AbortController()
      const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(c.signal)
      return { timeout, end: () => c.abort(new DOMException('', 'TimeoutError')) }
    }

    it('before the first word: 502', async () => {
      const { timeout, end } = limit()
      const hanging = vi.fn((_: unknown, init?: RequestInit) => new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal!.reason))))
      vi.stubGlobal('fetch', hanging)
      const answer = POST(request(ask()))
      await vi.waitFor(() => expect(hanging).toHaveBeenCalled())
      end()
      expect((await answer).status).toBe(502)
      expect(timeout).toHaveBeenCalledWith(CHAT_LIMITS.timeoutMs)
      expect(logs.join()).toMatch(/chat: upstream \((abort|error|stream failed)\)/)
    })

    it('in the middle: the visitor sees that it broke off', async () => {
      const { end } = limit()
      const enc = new TextEncoder()
      const body = new ReadableStream<Uint8Array>({
        start: (c) => c.enqueue(enc.encode(`data: ${JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: 'Duy ' }] }, index: 0 }] })}\r\n\r\n`)),
      })
      vi.stubGlobal('fetch', vi.fn(async (_: unknown, init?: RequestInit) => {
        init?.signal?.addEventListener('abort', () => void body.cancel().catch(() => {}))
        return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
      }))
      const res = await POST(request(ask()))
      expect(res.status).toBe(200)
      const text = expect(res.text()).rejects.toThrow()
      end()
      await text
      expect(logs.join()).not.toContain('answered')
    })
  })

  it.each([['MAX_TOKENS', 'length'], ['SAFETY', 'content-filter']])('an answer cut off by %s does not look finished', async (finish, reason) => {
    gemini({ finish })
    const res = await POST(request(ask()))
    await expect(res.text()).rejects.toThrow()
    expect(logs).toEqual([`ERROR chat: cut off (${reason})`])
  })

  it.each([429, 403, 404])('logs the status %i, so a used-up quota, a wrong key and a retired model can be told apart', async (status) => {
    gemini({ status })
    expect((await POST(request(ask()))).status).toBe(502)
    expect(logs).toEqual([`ERROR chat: upstream (error ${status})`])
    expectNoSecretsInLogs()
  })

  it('asks for a short answer, with room for models that think first', async () => {
    const tokens = async () => {
      const spy = gemini()
      await (await POST(request(ask()))).text()
      return JSON.parse(String((spy.mock.calls[0][1] as RequestInit).body)).generationConfig.maxOutputTokens
    }
    expect(await tokens()).toBe(500)
    vi.stubEnv('GEMINI_MODEL', 'gemini-3.8-flash')
    expect(await tokens()).toBe(1500)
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

  it('gives the CV as a full address, which a visitor can click', () => {
    vi.stubEnv('CONTENT_DIR', 'tests/fixtures')
    for (const lang of ['en', 'vi'] as const) {
      const prompt = systemPrompt(lang)
      expect(prompt).toMatch(/https?:\/\/[^\s/]+\/content\/CV_[^\s]+\.pdf/)
      expect(prompt).not.toMatch(/: \/content\//)
    }
  })
})
