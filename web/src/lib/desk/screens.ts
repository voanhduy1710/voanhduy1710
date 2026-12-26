import type { DeskData } from './data'

/**
 * Layout of the two monitor screens, shared by the canvas painter and the click hit test. Screens are drawn on a
 * 1600 x 1000 canvas (16:10); positions here are in those canvas pixels.
 */
export const SCREEN_W = 1600
export const SCREEN_H = 1000

/** Right monitor: title bar, then a 2 by 2 grid of demo cards. */
export const GRID = { top: 92, left: 44, gap: 28, bottom: 36 }

export type Rect = { x: number; y: number; w: number; h: number }

export function demoCardRects(count = 4): Rect[] {
  const w = (SCREEN_W - GRID.left * 2 - GRID.gap) / 2
  const h = (SCREEN_H - GRID.top - GRID.bottom - GRID.gap) / 2
  return Array.from({ length: count }, (_, i) => ({ x: GRID.left + (i % 2) * (w + GRID.gap), y: GRID.top + Math.floor(i / 2) * (h + GRID.gap), w, h }))
}

/** The demo card under a screen UV (three.js: u left -> right, v bottom -> top), or -1. */
export function cardAtUv(u: number, v: number, count = 4): number {
  const x = u * SCREEN_W
  const y = (1 - v) * SCREEN_H
  return demoCardRects(count).findIndex((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)
}

/** A token of a code line: text plus its syntax colour role. */
export type Token = { t: string; c: 'kw' | 'var' | 'prop' | 'str' | 'punc' | 'com' | 'fn' | 'num' }
export type CodeLine = Token[]

const str = (s: string): Token => ({ t: JSON.stringify(s), c: 'str' })

/** Wraps text into lines of at most `max` characters. */
export function wrapWords(text: string, max: number): string[] {
  const out: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + word.length > max) {
      out.push(line)
      line = word
    } else line = line ? `${line} ${word}` : word
  }
  if (line) out.push(line)
  return out
}

/** Packs quoted items into lines of at most `max` characters: `"a", "b",` */
export function packItems(items: readonly string[], max: number): string[][] {
  const out: string[][] = []
  let width = max + 1
  for (const it of items) {
    const w = JSON.stringify(it).length + 2
    if (width + w > max || !out.length) {
      out.push([])
      width = 0
    }
    out[out.length - 1].push(it)
    width += w
  }
  return out
}

const list = (items: readonly string[]): Token[] => items.flatMap((it, i) => [...(i ? [{ t: ', ', c: 'punc' } as Token] : []), str(it)])

/**
 * The left monitor's code, typed live: TypeScript built only from the README (name, title, status, roles, and the tools
 * with a logo per row of the skills table). Lines longer than `max` characters are wrapped or end with fewer tools.
 */
export function introCode(d: Pick<DeskData, 'name' | 'title' | 'status' | 'roles'> & { skills: Pick<DeskData['skills'][number], 'category' | 'logos'>[] }, max = 71): CodeLine[] {
  const lines: CodeLine[] = []
  const field = (name: string, value: string): CodeLine => [{ t: `  ${name}`, c: 'prop' }, { t: ': ', c: 'punc' }, str(value), { t: ',', c: 'punc' }]
  lines.push([{ t: 'export const ', c: 'kw' }, { t: 'me', c: 'var' }, { t: ' = {', c: 'punc' }])
  lines.push(field('name', d.name), field('title', d.title))
  if (d.status) lines.push(field('status', d.status))
  if (d.roles.length) {
    lines.push([{ t: '  roles', c: 'prop' }, { t: ': [', c: 'punc' }])
    for (const row of packItems(d.roles, max - 4)) lines.push([{ t: '    ', c: 'punc' }, ...list(row), { t: ',', c: 'punc' }])
    lines.push([{ t: '  ],', c: 'punc' }])
  }
  const groups = d.skills.filter((g) => g.logos.length)
  if (groups.length) {
    lines.push([{ t: '  skills', c: 'prop' }, { t: ': {', c: 'punc' }])
    for (const g of groups) {
      const room = max - JSON.stringify(g.category).length - 9
      lines.push([{ t: '    ', c: 'punc' }, { t: JSON.stringify(g.category), c: 'prop' }, { t: ': [', c: 'punc' }, ...list(packItems(g.logos.map((l) => l.name), room)[0]), { t: '],', c: 'punc' }])
    }
    lines.push([{ t: '  },', c: 'punc' }])
  }
  lines.push([{ t: '}', c: 'punc' }])
  return lines
}

/** Characters typed so far -> the visible part of the code (typing animation). */
export function typedSlice(lines: CodeLine[], chars: number): CodeLine[] {
  const out: CodeLine[] = []
  let left = chars
  for (const line of lines) {
    if (left <= 0) break
    const row: Token[] = []
    for (const tok of line) {
      if (left <= 0) break
      const part = tok.t.slice(0, left)
      row.push({ t: part, c: tok.c })
      left -= part.length
    }
    out.push(row)
    left -= 1 // the newline
  }
  return out
}

export const codeLength = (lines: CodeLine[]) => lines.reduce((n, l) => n + l.reduce((m, t) => m + t.t.length, 0) + 1, 0)

/**
 * Layout of the editor window on the left screen (canvas pixels). It is the 2D view's window drawn 1.4 times larger, so
 * its text can be read from the About stop.
 */
export const EDITOR = { title: 50, activity: 67, side: 418, status: 35, tabs: 52, split: 418, crumbs: 30, minimap: 104 }
/** Text layout of the code pane. */
export const CODE = { x: EDITOR.side + 92, top: EDITOR.split + EDITOR.tabs + EDITOR.crumbs + 28, lineH: 30, font: 23 }
/** Advance width of one character of the code font: the painter lays code out on this fixed grid. */
export const CODE_CH = CODE.font * 0.586
/** Code lines that fit above the status bar. */
export const CODE_ROWS = Math.floor((SCREEN_H - EDITOR.status - CODE.top) / CODE.lineH) + 1

/** Where the caret sits after the last character of these lines. */
export function caretAt(lines: CodeLine[]): Rect {
  const row = Math.max(lines.length - 1, 0)
  const col = (lines[row] ?? []).reduce((n, t) => n + t.t.length, 0)
  return { x: CODE.x + col * CODE_CH + 2, y: CODE.top + row * CODE.lineH - CODE.font * 0.86, w: 3, h: CODE.font * 1.15 }
}
