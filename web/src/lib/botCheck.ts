/**
 * Vercel BotID Basic (free on every plan) for the two endpoints that cost something. It only exists on Vercel: next.config.ts
 * sets `NEXT_PUBLIC_BOT_CHECK` in builds made there, and everywhere else this answers `ok` without a call.
 *
 * `unknown` = BotID could not answer (it is down, or OIDC is switched off in the project). The routes then refuse with 503 and
 * the visitor sees the email address, instead of the guard being off without anybody noticing.
 */
import { checkBotId } from 'botid/server'
import { BOT_CHECK_LEVEL } from './botRoutes'

const TIMEOUT_MS = 5000

export type BotVerdict = 'ok' | 'bot' | 'unknown'

export async function botVerdict(): Promise<BotVerdict> {
  if (process.env.NEXT_PUBLIC_BOT_CHECK !== '1') return 'ok'
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const { isBot } = await Promise.race([
      checkBotId({ advancedOptions: { checkLevel: BOT_CHECK_LEVEL } }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS)
      }),
    ])
    // Anything but a clear "not a bot" is not an answer.
    return isBot === false ? 'ok' : isBot === true ? 'bot' : 'unknown'
  } catch {
    return 'unknown'
  } finally {
    clearTimeout(timer)
  }
}
