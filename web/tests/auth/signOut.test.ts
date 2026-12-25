// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'

const KEY = 'sb-portfolio-auth'
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  localStorage.clear()
})

// With the real Supabase package; only the network is missing.
it('logging out without a connection still logs out this browser', async () => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://supabase.invalid')
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'test-key')
  const network = vi.fn(async () => {
    throw new TypeError('Failed to fetch')
  })
  vi.stubGlobal('fetch', network)
  const exp = Math.floor(Date.now() / 1000) + 3600
  localStorage.setItem(
    KEY,
    JSON.stringify({ access_token: `${b64({ alg: 'HS256' })}.${b64({ sub: 'u', exp })}.x`, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id: 'u', email: 'a@b.co' } }),
  )
  const { signOut } = await import('@/lib/auth/session')
  await signOut()
  expect(network).toHaveBeenCalled()
  expect(localStorage.getItem(KEY)).toBeNull()
})
