/**
 * `POST /api/chat` (JSON `{ lang, turns }`): the chat panel's question, answered by Gemini through the Vercel AI SDK
 * and streamed back as plain text. The model only answers from the site's public content (lib/chat.ts) and has no
 * tools.
 *
 * Env: `GEMINI_API_KEY` (server-only; the SDK sends it in the `x-goog-api-key` header), `GEMINI_MODEL` (default
 * `gemini-3.5-flash-lite`).
 *
 * Answers: 200 `text/plain` (streamed reply; an upstream failure after the first text errors the stream);
 * 400 `invalid`; 403 `forbidden` (no Origin, or another site's) or `bot` (Vercel BotID, lib/botCheck.ts); 429 `rate_limited` (per minute, or the day's cap); 502 `upstream` (Gemini failed or sent
 * no text; its slot is given back); 503 `not_configured`, or `unverified` when BotID gave no answer. Errors are `{ "error": "…" }`.
 * An answer that breaks off (time limit, length limit, Google's filter) errors the stream too, so it never looks finished.
 * Logs carry outcome codes and Gemini's status number only (429 quota, 400/403 key, 404 model): never the key, the visitor's text
 * or the upstream error. Closing the panel ends the request; vercel.json lets that reach this route (`supportsCancellation`).
 */
import { createGoogle, type GoogleLanguageModelOptions } from '@ai-sdk/google'
import { createTextStreamResponse, streamText } from 'ai'
import { botVerdict } from '@/lib/botCheck'
import { CHAT_LIMITS, checkChat, systemPrompt } from '@/lib/chat'
import { clientIp, createRateLimits } from '@/lib/contact'
import { isSameOrigin } from '@/lib/origin'

const DEFAULT_MODEL = 'gemini-3.5-flash-lite'

/** Per server instance; see createRateLimiter for why this is best effort. */
const limiter = createRateLimits(CHAT_LIMITS.rates)

function reply(status: number, error: string, outcome = error): Response {
  console[error === 'upstream' ? 'error' : 'info'](`chat: ${outcome}`)
  return Response.json({ error }, { status })
}

/** ` 429` for an error that carries an HTTP status, else nothing. */
function statusOf(error: unknown): string {
  const { statusCode } = (error ?? {}) as { statusCode?: unknown }
  return typeof statusCode === 'number' ? ` ${statusCode}` : ''
}

export async function POST(request: Request): Promise<Response> {
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) return reply(503, 'not_configured')
  if (!isSameOrigin(request.headers, request.url)) return reply(403, 'forbidden')

  const raw = await request.text().catch(() => '')
  if (raw.length > CHAT_LIMITS.maxBody) return reply(400, 'invalid', 'invalid (body too large)')
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    return reply(400, 'invalid', 'invalid (not JSON)')
  }
  const check = checkChat(body)
  if (!check.ok) return reply(400, 'invalid')
  const { lang, turns } = check.data

  // Before the limiter: bots must not use up the day's total.
  const verdict = await botVerdict()
  if (verdict === 'bot') return reply(403, 'bot')
  if (verdict === 'unknown') return reply(503, 'unverified', 'unverified (BotID gave no answer)')

  const ip = clientIp(request.headers)
  const reservedAt = Date.now()
  if (!limiter.take(ip, reservedAt)) return reply(429, 'rate_limited')

  const google = createGoogle({ apiKey })
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL
  const lite = model.includes('flash-lite')
  const result = streamText({
    model: google(model),
    instructions: systemPrompt(lang),
    messages: turns.map((t) => ({ role: t.role === 'model' ? ('assistant' as const) : ('user' as const), content: t.text })),
    maxOutputTokens: CHAT_LIMITS.maxOutputTokens + (lite ? 0 : CHAT_LIMITS.thinkingTokens),
    maxRetries: 0, // a retry spends quota
    // Gemini 3 thinks by default, which is slow: questions about a CV need little thought. Only flash-lite takes "minimal".
    providerOptions: { google: { thinkingConfig: { thinkingLevel: lite ? 'minimal' : 'low' } } satisfies GoogleLanguageModelOptions },
    // Closing the panel stops generation; so does an answer that takes too long.
    abortSignal: AbortSignal.any([request.signal, AbortSignal.timeout(CHAT_LIMITS.timeoutMs)]),
    onError: () => {}, // replaces the default, which logs the whole error
  })

  // A provider error does not throw: it arrives as an `error` part. Read up to the first text (or error) to choose
  // the status before anything is sent.
  const parts = result.stream[Symbol.asyncIterator]()
  let first: string | undefined
  let why = 'no text'
  try {
    for (;;) {
      const next = await parts.next()
      if (next.done) break
      const part = next.value
      if (part.type === 'error' || part.type === 'abort') {
        why = part.type === 'error' ? `error${statusOf(part.error)}` : 'abort'
        break
      }
      if (part.type === 'finish') why = `no text, finish ${part.finishReason}`
      if (part.type === 'text-delta' && part.text) {
        first = part.text
        break
      }
    }
  } catch {
    first = undefined
    why = 'stream failed'
  }
  if (first === undefined) {
    // Only a provider failure spent nothing. An empty or abandoned reply spent input tokens, so it keeps its slot.
    if ((why.startsWith('error') || why === 'stream failed') && !request.signal.aborted) limiter.refund(ip, reservedAt)
    await parts.return?.().catch(() => {})
    return reply(502, 'upstream', `upstream (${why})`)
  }

  const text = new ReadableStream<string>({
    start(controller) {
      controller.enqueue(first)
    },
    // Each pull must enqueue, close or error: a pull that does none of these is not called again.
    async pull(controller) {
      const broken = (outcome: string) => {
        // The visitor closing the panel is not a fault.
        console[request.signal.aborted ? 'info' : 'error'](`chat: ${request.signal.aborted ? 'closed by the visitor' : outcome}`)
        controller.error(new Error('upstream'))
      }
      try {
        for (;;) {
          const next = await parts.next()
          if (next.done) {
            console.info('chat: answered')
            controller.close()
            return
          }
          const part = next.value
          if (part.type === 'error') return broken(`upstream (after text${statusOf(part.error)})`)
          if (part.type === 'abort') return broken('cut off (time limit)')
          if (part.type === 'finish' && part.finishReason !== 'stop') return broken(`cut off (${part.finishReason})`)
          if (part.type === 'text-delta' && part.text) {
            controller.enqueue(part.text)
            return
          }
        }
      } catch {
        broken('upstream (after text)')
      }
    },
    async cancel() {
      await parts.return?.().catch(() => {})
    },
  })
  return createTextStreamResponse({ stream: text, headers: { 'Cache-Control': 'no-store' } })
}
