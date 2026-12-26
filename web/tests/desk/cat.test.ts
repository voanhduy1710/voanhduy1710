import { afterEach, describe, expect, it, vi } from 'vitest'
import { CatMood, RETURN_S, STILL_S, STROKE_S } from '@/lib/desk/cat'
import { PURR_KEY, purrMuted, purrSamples, savePurrMuted } from '@/lib/desk/purr'

const run = (m: CatMood, seconds: number, each?: () => void, still = false) => {
  for (let t = 0; t < seconds; t += 1 / 60) {
    each?.()
    m.step(1 / 60, still)
  }
}

/** With the hand loaded, as in the scene. */
const awake = () => Object.assign(new CatMood(), { handReady: true })

describe('the cat', () => {
  it('sleeps with its eyes shut; now and then an ear or its tail twitches', () => {
    const m = new CatMood()
    const seen = { eyes: 0, flick: 0, tail: 0 }
    run(m, 40, () => {
      seen.eyes = Math.max(seen.eyes, m.eyes)
      seen.flick = Math.max(seen.flick, m.flick)
      seen.tail = Math.max(seen.tail, m.tail)
    })
    expect(seen.eyes).toBe(0)
    expect(seen.flick).toBeGreaterThan(0.5)
    expect(seen.tail).toBeGreaterThan(0.3)
    expect([m.petting, m.bliss, m.hearts, m.hand.come]).toEqual([false, 0, 0, 0])
  })
  it('gets three strokes for a click, half opens its eyes, and falls asleep again', () => {
    const m = awake()
    m.call()
    expect(m.petting).toBe(true)
    const seen = { eyes: 0, push: 0 }
    run(m, 4, () => {
      seen.eyes = Math.max(seen.eyes, m.eyes)
      seen.push = Math.max(seen.push, m.push)
    })
    expect(seen.eyes).toBeGreaterThan(0.2)
    expect(seen.eyes).toBeLessThan(0.5)
    expect(seen.push).toBeGreaterThan(0.5)
    run(m, 3 * (STROKE_S + RETURN_S) + 6)
    expect(m.hearts).toBeGreaterThan(0)
    expect([m.petting, m.bliss, m.eyes, m.hand.come]).toEqual([false, 0, 0, 0])
  })
  it('goes on when it is clicked again, without starting over', () => {
    const m = awake()
    m.pet()
    run(m, 2)
    let last = m.hand.along
    for (let i = 0; i < 20; i++) {
      m.pet()
      run(m, 0.3, () => {
        expect(Math.abs(m.hand.along - last)).toBeLessThan(0.05)
        last = m.hand.along
      })
      expect(m.hand.come).toBeGreaterThan(0.5)
    }
  })
  it('never jumps from one frame to the next', () => {
    const m = awake()
    // Out of sight the hand goes back to where it starts.
    const now = () => [m.bliss, m.eyes, m.push, m.hand.come, m.hand.come > 0 ? m.hand.along : 1, m.hand.lift]
    m.pet()
    while (m.hand.come === 0) m.step(1 / 60)
    let last = now()
    run(m, 16, () => {
      now().forEach((v, i) => expect(Math.abs(v - last[i])).toBeLessThan(0.12))
      last = now()
    })
  })
  it('is stroked with the mouse or a finger for as long as they move', () => {
    const m = awake()
    m.stroke(20)
    expect(m.petting).toBe(false)
    run(m, 8, () => m.stroke(6))
    expect(m.petting).toBe(true)
    expect(m.hand.come).toBeGreaterThan(0.9)
    run(m, 16)
    expect(m.petting).toBe(false)
  })
  it('waits for the hand, and stays asleep when it cannot be loaded', () => {
    const m = new CatMood()
    m.pet()
    run(m, 3)
    expect([m.petting, m.hand.come, m.eyes]).toEqual([true, 0, 0])
    expect(m.happy).toBe(false)
    m.cancel()
    run(m, 1)
    expect(m.petting).toBe(false)
  })
  it('is only happy while the hand is there, and once per visit of the hand', () => {
    const m = new CatMood()
    const turns: boolean[] = []
    const watch = () => {
      if (m.happy !== (turns.at(-1) ?? false)) turns.push(m.happy)
      if (m.happy && turns.length === 1 && !m.petting) throw new Error('happy without a hand')
    }
    m.pet()
    run(m, 3, watch)
    expect(turns).toEqual([])
    m.handReady = true
    let first = 0
    run(m, 3 * (STROKE_S + RETURN_S) + 8, () => {
      watch()
      if (m.happy && !first) first = m.hand.come
    })
    expect(first).toBeGreaterThanOrEqual(0.8)
    expect(turns).toEqual([true, false])
  })
  it('petted and left again before the hand was loaded: no hand comes later', () => {
    const m = new CatMood()
    m.pet()
    run(m, 0.5)
    m.settle()
    m.handReady = true
    run(m, 3, () => expect(m.hand.come).toBe(0))
    expect([m.petting, m.happy]).toEqual([false, false])
  })
  it('with reduced motion the hand rests on it, only the eyes change, and it comes to rest', () => {
    const m = awake()
    m.pet()
    m.step(1 / 60, true)
    expect([m.hand.come, m.bliss, m.push, m.flick, m.tail]).toEqual([1, 1, 0, 0, 0])
    expect(m.happy).toBe(true)
    expect(m.eyes).toBeGreaterThan(0.2)
    run(m, STILL_S + 0.5, undefined, true)
    expect(m.step(1 / 60, true)).toBe(false)
    expect([m.petting, m.happy, m.eyes, m.hand.come]).toEqual([false, false, 0, 0])
  })
  it('the hand finishes its stroke and leaves when the visitor goes away', () => {
    const m = awake()
    m.pet()
    run(m, 1.5)
    m.settle()
    run(m, STROKE_S + 4)
    expect(m.petting).toBe(false)
  })
})

describe('the purr', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('is a soft loop without a click at its seam', () => {
    const s = purrSamples(8000)
    expect(s).toHaveLength(24000)
    expect(Math.max(...s.map(Math.abs))).toBeCloseTo(1, 3)
    let step = 0
    for (let i = 1; i < s.length; i++) step = Math.max(step, Math.abs(s[i] - s[i - 1]))
    expect(Math.abs(s[0] - s[s.length - 1])).toBeLessThanOrEqual(step)
  })
  it('remembers mute, and only mute', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) })
    expect(purrMuted()).toBe(false)
    savePurrMuted(true)
    expect([purrMuted(), store.get(PURR_KEY)]).toEqual([true, 'off'])
    savePurrMuted(false)
    expect([purrMuted(), store.size]).toEqual([false, 0])
  })
  it('works without storage', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') }, removeItem: () => { throw new Error('blocked') } })
    expect(purrMuted()).toBe(false)
    expect(() => savePurrMuted(true)).not.toThrow()
  })
})
