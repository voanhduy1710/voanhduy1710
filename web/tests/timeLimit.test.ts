import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { withTimeLimit } from '@/lib/timeLimit'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('withTimeLimit', () => {
  it('gives the result of the request and leaves no timer behind', async () => {
    expect(await withTimeLimit(1000, async () => 'answer')).toBe('answer')
    await expect(withTimeLimit(1000, async () => Promise.reject(new Error('offline')))).rejects.toThrow('offline')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('ends a request that never answers and ignores the signal, and says so through the signal', async () => {
    let signal: AbortSignal | undefined
    const waiting = withTimeLimit(1000, (s) => {
      signal = s
      return new Promise(() => {})
    })
    const failed = expect(waiting).rejects.toThrow('timeout')
    await vi.advanceTimersByTimeAsync(1000)
    await failed
    expect(signal?.aborted).toBe(true)
  })

  it('ends at once when the visitor stops it', async () => {
    const stop = new AbortController()
    const failed = expect(withTimeLimit(1000, () => new Promise(() => {}), stop.signal)).rejects.toThrow('stopped')
    stop.abort()
    await failed
    await expect(withTimeLimit(1000, () => new Promise(() => {}), stop.signal)).rejects.toThrow('stopped')
    expect(vi.getTimerCount()).toBe(0)
  })
})
