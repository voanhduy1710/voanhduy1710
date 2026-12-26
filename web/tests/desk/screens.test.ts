import { describe, expect, it } from 'vitest'
import { cardAtUv, caretAt, CODE, CODE_CH, codeLength, demoCardRects, introCode, packItems, SCREEN_H, SCREEN_W, typedSlice, wrapWords } from '@/lib/desk/screens'

const me = { name: 'A "B" C', title: 'Dev', status: 'Open', roles: ['One', 'Two'], skills: [{ category: 'Data', logos: [{ name: 'Python', cell: 0 }, { name: 'Dagster', cell: 1 }] }, { category: 'None', logos: [] }] }

describe('right screen hit test', () => {
  it('finds each card from its centre, with v counted from the bottom', () => {
    demoCardRects(4).forEach((r, i) => {
      expect(cardAtUv((r.x + r.w / 2) / SCREEN_W, 1 - (r.y + r.h / 2) / SCREEN_H)).toBe(i)
    })
  })
  it('misses the title bar, the gaps and cards that are not there', () => {
    expect(cardAtUv(0.5, 0.99)).toBe(-1)
    expect(cardAtUv(0.5, 0.5)).toBe(-1)
    const last = demoCardRects(4)[3]
    expect(cardAtUv((last.x + 10) / SCREEN_W, 1 - (last.y + 10) / SCREEN_H, 3)).toBe(-1)
  })
  it('keeps all cards on the screen', () => {
    for (const r of demoCardRects(4)) {
      expect(r.x + r.w).toBeLessThanOrEqual(SCREEN_W)
      expect(r.y + r.h).toBeLessThanOrEqual(SCREEN_H)
    }
  })
})

describe('left screen code', () => {
  const code = introCode(me, 26)
  const text = (lines: typeof code) => lines.map((l) => l.map((t) => t.t).join('')).join('\n')

  it('uses only the given facts, quoted safely', () => {
    expect(text(code)).toContain('"Data": ["Python"],')
    expect(text(code)).not.toContain('None')
    expect(text(code)).toContain('name: "A \\"B\\" C"')
    expect(text(code)).toContain('"Two"')
  })
  it('leaves out what is missing', () => {
    const t = text(introCode({ name: 'A', title: 'B', roles: [], skills: [] }))
    expect(t).not.toContain('status')
    expect(t).not.toContain('roles')
    expect(t).not.toContain('skills')
  })
  it('types from nothing to everything', () => {
    expect(typedSlice(code, 0)).toEqual([])
    expect(text(typedSlice(code, codeLength(code)))).toBe(text(code))
    expect(text(typedSlice(code, 5))).toBe('expor')
  })
  it('puts the caret after the last character', () => {
    expect(caretAt([[{ t: 'ab', c: 'kw' }], [{ t: 'abc', c: 'kw' }]])).toMatchObject({ x: CODE.x + 3 * CODE_CH + 2 })
    expect(caretAt([]).x).toBe(CODE.x + 2)
  })
  it('packs items into lines, and never drops one that is too long', () => {
    expect(packItems(['a', 'b', 'c'], 10)).toEqual([['a', 'b'], ['c']])
    expect(packItems(['a very long one', 'b'], 5)).toEqual([['a very long one'], ['b']])
  })
  it('wraps words without losing any', () => {
    expect(wrapWords('a bb  ccc dddd', 5)).toEqual(['a bb', 'ccc', 'dddd'])
    expect(wrapWords('', 5)).toEqual([])
  })
})
