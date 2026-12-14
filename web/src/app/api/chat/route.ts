/**
 * `POST /api/chat` (JSON `{ lang, turns }`): the chat panel's question, answered by Gemini through the Vercel AI SDK
 * and streamed back as plain text. The model only answers from the site's public content (lib/chat.ts) and has no
 * tools.
 *
 * Env: `GEMINI_API_KEY` (server-only; the SDK sends it in the `x-goog-api-key` header), `GEMINI_MODEL` (default
 * `gemini-3.5-flash-lite`).
 *
 * Answers: 200 `text/plain` (streamed reply; an upstream failure after the first text errors the stream);
 * 400 `invalid`; 403 `forbidden` (another site's Origin); 429 `rate_limited`; 502 `upstream` (Gemini failed or sent
 * no text; its slot is given back); 503 `not_configured`. Errors are `{ "error": "…" }`.
 * Logs carry outcome codes only: never the key, the visitor's text or the upstream error.
 */
import { createGoogle, type GoogleLanguageModelOptions } from '@ai-sdk/google'
import { createTextStreamResponse, streamText } from 'ai'
import { CHAT_LIMITS, checkChat, isForeignOrigin, systemPrompt } from '@/lib/chat'
import { clientIp, createRateLimiter } from '@/lib/contact'

const DEFAULT_MODEL = 'gemini-3.5-flash-lite'

/** Per server instance; see createRateLimiter for why this is best effort. */
const limiter = createRateLimiter(CHAT_LIMITS.rate)

function reply(status: number, error: string, outcome = error): Response {
  console.info(`chat: ${outcome}`)
  return Response.json({ error }, { status })
}

export async function POST(request: Request): Promise<Response> {
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) return reply(503, 'not_configured')
  if (isForeignOrigin(request.headers, request.url)) return reply(403, 'forbidden')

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

  const ip = clientIp(request.headers)
  const reservedAt = Date.now()
  if (!limiter.take(ip, reservedAt)) return reply(429, 'rate_limited')

  const google = createGoogle({ apiKey })
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL
  const result = streamText({
    model: google(model),
    instructions: systemPrompt(lang),
    messages: turns.map((t) => ({ role: t.role === 'model' ? ('assistant' as const) : ('user' as const), content: t.text })),
    maxOutputTokens: CHAT_LIMITS.maxOutputTokens,
    maxRetries: 0, // a retry spends quota
    // Gemini 3 thinks by default, which is slow: questions about a CV need little thought. Only flash-lite takes "minimal".
    providerOptions: { google: { thinkingConfig: { thinkingLevel: model.includes('flash-lite') ? 'minimal' : 'low' } } satisfies GoogleLanguageModelOptions },
    abortSignal: request.signal, // closing the panel stops generation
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
      if (part.type === 'error') {
        why = 'error'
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
    if ((why === 'error' || why === 'stream failed') && !request.signal.aborted) limiter.refund(ip, reservedAt)
    await parts.return?.().catch(() => {})
    return reply(502, 'upstream', `upstream (${why})`)
  }

  const text = new ReadableStream<string>({
    start(controller) {
      controller.enqueue(first)
    },
    // Each pull must enqueue, close or error: a pull that does none of these is not called again.
    async pull(controller) {
      try {
        for (;;) {
          const next = await parts.next()
          if (next.done) {
            console.info('chat: answered')
            controller.close()
            return
          }
          if (next.value.type === 'error') {
            console.info('chat: upstream (after text)')
            controller.error(new Error('upstream'))
            return
          }
          if (next.value.type === 'text-delta' && next.value.text) {
            controller.enqueue(next.value.text)
            return
          }
        }
      } catch {
        console.info('chat: upstream (after text)')
        controller.error(new Error('upstream'))
      }
    },
    async cancel() {
      await parts.return?.().catch(() => {})
    },
  })
  return createTextStreamResponse({ stream: text, headers: { 'Cache-Control': 'no-store' } })
}
