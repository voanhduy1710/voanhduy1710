import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const checkBotId = vi.hoisted(() => vi.fn())
vi.mock('botid/server', () => ({ checkBotId }))

import { POST as chat } from '@/app/api/chat/route'
import { POST as contact } from '@/app/api/contact/route'
import { botVerdict } from '@/lib/botCheck'
import { BOT_ROUTES } from '@/lib/botRoutes'

const post = (path: string, body: unknown) =>
  new Request(`http://localhost${path}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://localhost', host: 'localhost' }, body: JSON.stringify(body) })
const message = (elapsedMs = 10_000) => post('/api/contact', { name: 'Jane', email: 'jane@example.com', company: '', message: 'Hello there', website: '', elapsedMs, lang: 'en' })
const question = () => post('/api/chat', { lang: 'en', turns: [{ role: 'user', text: 'Hi' }] })

let upstream: ReturnType<typeof vi.fn>
beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {})
  upstream = vi.fn(async () => Response.json({ id: 'x' }))
  vi.stubGlobal('fetch', upstream)
  vi.stubEnv('NEXT_PUBLIC_BOT_CHECK', '1')
  vi.stubEnv('RESEND_API_KEY', 're_test_not_a_real_key')
  vi.stubEnv('CONTACT_TO', 'inbox@example.com')
  vi.stubEnv('SUPABASE_SECRET_KEY', '')
  vi.stubEnv('GEMINI_API_KEY', 'gemini_test_not_a_real_key')
})
afterEach(() => {
  checkBotId.mockReset()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('BotID', () => {
  it('is not called outside Vercel', async () => {
    vi.stubEnv('NEXT_PUBLIC_BOT_CHECK', '')
    expect(await botVerdict()).toBe('ok')
    expect((await contact(message())).status).toBe(200)
    expect(checkBotId).not.toHaveBeenCalled()
  })

  it('browser and server ask for the same level, on both endpoints', async () => {
    checkBotId.mockResolvedValue({ isBot: false })
    expect(await botVerdict()).toBe('ok')
    expect(BOT_ROUTES.map((r) => `${r.method} ${r.path}`)).toEqual(['POST /api/contact', 'POST /api/chat'])
    for (const r of BOT_ROUTES) expect(checkBotId).toHaveBeenCalledWith({ advancedOptions: r.advancedOptions })
  })

  it('a visitor gets through', async () => {
    checkBotId.mockResolvedValue({ isBot: false })
    expect(await (await contact(message())).json()).toMatchObject({ ok: true, emailed: true })
    expect(upstream).toHaveBeenCalledTimes(1)
  })

  it('a bot is refused before anything is sent or spent', async () => {
    checkBotId.mockResolvedValue({ isBot: true })
    for (const res of [await contact(message()), await chat(question())]) {
      expect(res.status).toBe(403)
      expect(await res.json()).toEqual({ error: 'bot' })
    }
    expect(upstream).not.toHaveBeenCalled()
  })

  it('no answer from BotID: 503, nothing sent', async () => {
    for (const reply of [() => Promise.reject(new Error('no OIDC token')), () => Promise.resolve({})]) {
      checkBotId.mockImplementation(reply)
      for (const res of [await contact(message()), await chat(question())]) {
        expect(res.status).toBe(503)
        expect(await res.json()).toEqual({ error: 'unverified' })
      }
    }
    expect(upstream).not.toHaveBeenCalled()
  })

  it('does not wait for ever', async () => {
    vi.useFakeTimers()
    checkBotId.mockReturnValue(new Promise(() => {}))
    const verdict = botVerdict()
    await vi.advanceTimersByTimeAsync(5000)
    expect(await verdict).toBe('unknown')
  })

  it('also guards test mode, and leaves obvious junk to the field checks', async () => {
    vi.stubEnv('RESEND_API_KEY', '')
    vi.stubEnv('CONTACT_TEST_MODE', '1')
    vi.stubEnv('VERCEL', '')
    checkBotId.mockResolvedValue({ isBot: true })
    expect((await contact(message())).status).toBe(403)
    checkBotId.mockClear()
    expect((await contact(message(10))).status).toBe(400)
    expect(checkBotId).not.toHaveBeenCalled()
  })
})
