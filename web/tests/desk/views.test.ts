// @vitest-environment jsdom
import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_VIEW, pickView, readView, saveView, VIEW_IDS, viewPlate, viewText, viewTexture, viewThumb, WINDOW_KEY } from '@/lib/desk/views'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('the view outside the window', () => {
  it('offers twelve views, Hanoi at night first and by default', () => {
    expect(new Set(VIEW_IDS).size).toBe(12)
    expect(VIEW_IDS[0]).toBe('hanoi')
    expect(DEFAULT_VIEW).toBe('hanoi')
    expect(readView()).toBe('hanoi')
  })
  it('remembers the choice', () => {
    expect(saveView('neon')).toBe(true)
    expect(localStorage.getItem(WINDOW_KEY)).toBe('neon')
    expect(readView()).toBe('neon')
  })
  it('falls back to the default for anything it does not know', () => {
    for (const v of ['', 'paris', 'space', 'dalat', 'NEON', '__proto__', null, undefined]) expect(pickView(v)).toBe('hanoi')
    // The last two were offered once, so visitors may still have them saved.
    for (const v of ['paris', 'space', 'dalat']) {
      localStorage.setItem(WINDOW_KEY, v)
      expect(readView()).toBe('hanoi')
    }
  })
  it('works when the browser blocks storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(readView()).toBe('hanoi')
    expect(saveView('neon')).toBe(false)
  })
  it.each(VIEW_IDS)('%s: names, own text, pictures of a sensible size', (id) => {
    for (const lang of ['en', 'vi'] as const) {
      const { name, text } = viewText(lang, id)
      expect(name.length).toBeLessThan(26)
      expect(text.length).toBeGreaterThan(30)
      // Only the Hanoi picture is described as the lake.
      expect(/Hoan Kiem|Hoàn Kiếm/.test(text)).toBe(id === 'hanoi')
    }
    const kb = (p: string) => {
      const f = join(process.cwd(), 'public', p)
      return existsSync(f) ? statSync(f).size / 1024 : NaN
    }
    expect(kb(viewTexture(id, 'high'))).toBeLessThan(700)
    expect(kb(viewTexture(id, 'low'))).toBeLessThan(260)
    expect(kb(viewThumb(id))).toBeLessThan(25)
    expect(viewPlate(id).w).toBe(6.1)
    // The taller pictures grew upwards only.
    if (id !== 'hanoi') expect(viewPlate(id).y - viewPlate(id).h / 2).toBeCloseTo(-2.01)
  })
})
