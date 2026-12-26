import { inlineText } from '@/lib/content/inline'
import type { DeskData } from '@/lib/desk/data'
import { cellAt, EDITOR_ICONS, EDITOR_SHEET, type EditorIcon } from '@/lib/desk/icons'
import { caretAt, CODE, CODE_CH, CODE_ROWS, EDITOR, SCREEN_H, SCREEN_W, wrapWords, type CodeLine, type Token } from '@/lib/desk/screens'

/**
 * The left monitor: the editor window of the 2D view (same bars, explorer, icons and colours), split in two groups:
 * the About Me page on top and `about.ts`, typed live, below. The window is painted once; typing only repaints the code.
 */

/** Colours of the 2D view (`--vsc-*` in globals.css, VS Code Dark Modern). */
const C = {
  bar: '#1f1f1f',
  side: '#181818',
  editor: '#1f1f1f',
  border: '#2b2b2b',
  selection: '#37373d',
  accent: '#0078d4',
  text: '#cccccc',
  muted: '#9d9d9d',
  heading: '#e7e7e7',
  status: '#a8a8a8',
  title: '#b4b4b4',
  guide: '#3a3a3a',
  teal: '#4ec9b0',
} as const

/** Syntax colours of the editor theme. */
const SYNTAX: Record<Token['c'], string> = { kw: '#569cd6', var: '#4fc1ff', prop: '#9cdcfe', str: '#ce9178', punc: '#d4d4d4', com: '#6a9955', fn: '#dcdcaa', num: '#b5cea8' }

const MONO = '"Cascadia Code", "JetBrains Mono", Consolas, "Courier New", monospace'
const UI = '"Segoe UI", system-ui, sans-serif'

type Sheet = CanvasImageSource | null
type Ctx = CanvasRenderingContext2D

function icon(ctx: Ctx, sheet: Sheet, name: EditorIcon, x: number, y: number, size: number) {
  if (!sheet) return
  const at = cellAt(EDITOR_SHEET, EDITOR_ICONS.indexOf(name))
  ctx.drawImage(sheet, at.x, at.y, EDITOR_SHEET.cell, EDITOR_SHEET.cell, x - size / 2, y - size / 2, size, size)
}

/** A folder's or a section's chevron: to the right, or down when open. */
function chevron(ctx: Ctx, x: number, y: number, open: boolean) {
  ctx.save()
  ctx.translate(x, y)
  if (open) ctx.rotate(Math.PI / 2)
  ctx.strokeStyle = C.muted
  ctx.lineWidth = 1.8
  ctx.beginPath()
  ctx.moveTo(-3, -5.5)
  ctx.lineTo(3, 0)
  ctx.lineTo(-3, 5.5)
  ctx.stroke()
  ctx.restore()
}

function fill(ctx: Ctx, color: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color
  ctx.fillRect(x, y, w, h)
}

/** Text with its middle at `y`; returns where it ends. */
function put(ctx: Ctx, text: string, x: number, y: number, font: string, color: string, max?: number) {
  ctx.font = font
  ctx.fillStyle = color
  let t = text
  if (max) while (t.length > 1 && ctx.measureText(t).width > max) t = `${t.replace(/…$/, '').slice(0, -1).trimEnd()}…`
  ctx.fillText(t, x, y)
  return x + ctx.measureText(t).width
}

/** Which slanted tiles behind the hero are lit (column, row): the 2D view's pattern, standing still. */
const LIT: [number, number, string][] = [[0, 1, '#1b2c38'], [2, 0, '#1d2b33'], [5, 0, '#303030'], [7, 1, '#2d2d2d'], [8, 0, '#303030'], [9, 2, '#1b2f3d'], [3, 2, '#2b2b2b'], [10, 1, '#1b2c38']]

function hero(ctx: Ctx, sheet: Sheet, d: DeskData) {
  const [x0, y0, w, h] = [EDITOR.side, EDITOR.title + EDITOR.tabs, SCREEN_W - EDITOR.side, EDITOR.split - EDITOR.title - EDITOR.tabs]
  ctx.save()
  ctx.beginPath()
  ctx.rect(x0, y0, w, h)
  ctx.clip()
  fill(ctx, C.editor, x0, y0, w, h)
  ctx.transform(1, 0, -0.26, 1, x0 + 40, y0 - 34)
  for (let row = 0; row < 3; row++) {
    for (let col = -1; col < 12; col++) {
      const lit = LIT.find((l) => l[0] === col && l[1] === row)
      ctx.beginPath()
      ctx.roundRect(col * 118, row * 158, 108, 148, 20)
      if (lit) {
        ctx.fillStyle = lit[2]
        ctx.fill()
      }
      ctx.lineWidth = 1.4
      ctx.strokeStyle = lit ? '#3c4247' : '#292929'
      ctx.stroke()
    }
  }
  ctx.restore()
  const x = x0 + 66
  put(ctx, d.name, x, y0 + 66, `400 66px ${UI}`, '#f2f4fb')
  let at = x
  if (d.status) {
    ctx.fillStyle = 'rgba(34,197,94,0.2)'
    ctx.beginPath()
    ctx.arc(x + 8, y0 + 131, 11, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#22c55e'
    ctx.beginPath()
    ctx.arc(x + 8, y0 + 131, 6.5, 0, Math.PI * 2)
    ctx.fill()
    at = put(ctx, d.status, x + 28, y0 + 130, `400 24px ${UI}`, '#dfe3f2') + 12
    at = put(ctx, '/', at, y0 + 130, `400 24px ${UI}`, '#6f7591') + 12
  }
  put(ctx, d.roles[0] ?? d.title, at, y0 + 130, `400 24px ${UI}`, C.teal)
  const lines = wrapWords(d.summary[0] ? inlineText(d.summary[0]).trim() : '', 94)
  lines.slice(0, 2).forEach((l, i) => put(ctx, i === 1 && lines.length > 2 ? `${l} …` : l, x, y0 + 174 + i * 30, `400 21px ${UI}`, '#c9cde0', SCREEN_W - x - 50))
  // Buttons.
  const by = y0 + 262
  icon(ctx, sheet, 'github', x + 16, by, 32)
  const button = (label: string, bx: number, solid: boolean) => {
    ctx.font = `400 20px ${UI}`
    const tw = ctx.measureText(label).width + (solid ? 66 : 44)
    ctx.beginPath()
    ctx.roundRect(bx, by - 23, tw, 46, 23)
    if (solid) {
      ctx.fillStyle = '#f3f4f8'
      ctx.fill()
      icon(ctx, sheet, 'download', bx + 30, by, 19)
    } else {
      ctx.fillStyle = C.editor
      ctx.fill()
      ctx.strokeStyle = '#4a4a4a'
      ctx.lineWidth = 1.5
      ctx.stroke()
    }
    put(ctx, label, bx + (solid ? 46 : 22), by, `400 20px ${UI}`, solid ? '#14172a' : '#e3e6f3')
    return bx + tw + 16
  }
  button(`${d.editor.contact} →`, button(d.editor.download, x + 52, true), false)
}

/** One editor group's tab strip: the active tab, then icons at the right. */
function tabs(ctx: Ctx, sheet: Sheet, y: number, tab: { icon: EditorIcon; label: string }, focus: boolean, right: EditorIcon[]) {
  const x0 = EDITOR.side
  fill(ctx, C.side, x0, y, SCREEN_W - x0, EDITOR.tabs)
  fill(ctx, C.border, x0, y + EDITOR.tabs - 1, SCREEN_W - x0, 1)
  ctx.font = `400 20px ${UI}`
  const w = ctx.measureText(tab.label).width + 104
  fill(ctx, C.editor, x0, y, w, EDITOR.tabs)
  fill(ctx, focus ? C.accent : '#454545', x0, y, w, 2)
  fill(ctx, C.border, x0 + w, y, 1, EDITOR.tabs)
  const cy = y + EDITOR.tabs / 2
  icon(ctx, sheet, tab.icon, x0 + 32, cy, 22)
  put(ctx, tab.label, x0 + 53, cy, `400 20px ${UI}`, '#ffffff')
  icon(ctx, sheet, 'close', x0 + w - 26, cy, 13)
  right.forEach((n, i) => icon(ctx, sheet, n, SCREEN_W - 30 - (right.length - 1 - i) * 42, cy, n === 'claude' || n === 'chatgpt' ? 26 : 22))
}

/** Everything but the code: bars, explorer, hero, tabs, status bar. */
export function paintWindow(ctx: Ctx, sheet: Sheet, d: DeskData) {
  const e = d.editor
  const [W, H] = [SCREEN_W, SCREEN_H]
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  fill(ctx, C.editor, 0, 0, W, H)

  // Title bar: logo, menu, title, layout toggles, window buttons.
  fill(ctx, C.bar, 0, 0, W, EDITOR.title)
  icon(ctx, sheet, 'vscode', 27, 25, 28)
  let x = 60
  for (const m of e.menu) x = put(ctx, m, x, 25, `400 19px ${UI}`, C.text) + 22
  ctx.font = `400 19px ${UI}`
  const tw = ctx.measureText(e.windowTitle).width
  put(ctx, e.windowTitle, Math.max((W - tw) / 2, x + 20), 25, `400 19px ${UI}`, C.title)
  const [layout, buttons] = [['sidebar', 'panel', 'secondary'], ['minimize', 'restore', 'close']] as const
  layout.forEach((n, i) => icon(ctx, sheet, n, W - 336 + i * 48, 25, 22))
  buttons.forEach((n, i) => icon(ctx, sheet, n, W - 164 + i * 66, 25, 15))
  fill(ctx, C.border, 0, EDITOR.title - 1, W, 1)

  // Activity bar.
  const top = EDITOR.title
  const bottom = H - EDITOR.status
  fill(ctx, C.side, 0, top, EDITOR.side, bottom - top)
  fill(ctx, '#ffffff', 0, top + 9, 3, 50)
  ;(['files', 'search', 'source', 'run', 'extensions', 'github'] as const).forEach((n, i) => icon(ctx, sheet, n, 33, top + 34 + i * 68, 34))
  ctx.fillStyle = C.accent
  ctx.beginPath()
  ctx.arc(47, top + 34 + 2 * 68 + 10, 12, 0, Math.PI * 2)
  ctx.fill()
  ctx.textAlign = 'center'
  put(ctx, String(e.badge), 47, top + 34 + 2 * 68 + 11, `600 15px ${UI}`, '#ffffff')
  ctx.textAlign = 'left'
  icon(ctx, sheet, 'account', 33, bottom - 102, 34)
  icon(ctx, sheet, 'settings', 33, bottom - 36, 34)
  fill(ctx, C.border, EDITOR.activity, top, 1, bottom - top)
  fill(ctx, C.border, EDITOR.side - 1, top, 1, bottom - top)

  // Explorer: heading with the language switch, sections, tree.
  const sx = EDITOR.activity
  const sw = EDITOR.side - sx - 1
  put(ctx, e.explorer.toUpperCase(), sx + 26, top + 26, `400 16px ${UI}`, C.text, 190)
  ctx.beginPath()
  ctx.roundRect(sx + sw - 140, top + 10, 84, 32, 6)
  ctx.strokeStyle = '#454545'
  ctx.lineWidth = 1.5
  ctx.stroke()
  const en = d.lang === 'en'
  ctx.fillStyle = C.accent
  ctx.beginPath()
  ctx.roundRect(sx + sw - 140 + (en ? 0 : 42), top + 10, 42, 32, 6)
  ctx.fill()
  ctx.textAlign = 'center'
  put(ctx, 'EN', sx + sw - 119, top + 27, `600 15px ${UI}`, en ? '#ffffff' : C.muted)
  put(ctx, 'VI', sx + sw - 77, top + 27, `600 15px ${UI}`, en ? C.muted : '#ffffff')
  ctx.textAlign = 'left'
  icon(ctx, sheet, 'more', sx + sw - 28, top + 26, 22)
  const section = (label: string, y: number, open: boolean) => {
    fill(ctx, C.border, sx, y, sw, 1)
    chevron(ctx, sx + 19, y + 18, open)
    put(ctx, label.toUpperCase(), sx + 36, y + 18, `700 16px ${UI}`, C.text)
  }
  section(e.openEditors, top + 52, false)
  section('voanhduy1710', top + 87, true)
  const listTop = top + 124
  const listEnd = bottom - 35 * e.sections.length
  ctx.save()
  ctx.beginPath()
  ctx.rect(sx, listTop, sw, listEnd - listTop)
  ctx.clip()
  const rowH = 34
  e.rows.forEach((r, i) => {
    const y = listTop + i * rowH
    if (y > listEnd) return
    if (r.selected) {
      ctx.fillStyle = C.selection
      ctx.beginPath()
      ctx.roundRect(sx + 3, y, sw - 6, rowH, 4)
      ctx.fill()
    }
    for (let k = 0; k < r.depth; k++) fill(ctx, C.guide, sx + 29 + k * 24, y, 1.5, rowH)
    const rx = sx + 30 + r.depth * 24
    const cy = y + rowH / 2
    if (r.open !== undefined) chevron(ctx, rx, cy, r.open)
    icon(ctx, sheet, r.icon, rx + 27, cy, 22)
    put(ctx, r.label, rx + 46, cy, `400 19px ${UI}`, r.selected ? '#ffffff' : C.text, EDITOR.side - rx - 58)
  })
  ctx.restore()
  e.sections.forEach((l, i) => section(l, listEnd + i * 35, false))

  // Upper group: the About Me page. Lower group: about.ts.
  tabs(ctx, sheet, top, { icon: 'star', label: e.tab }, false, ['claude', 'chatgpt', 'changes', 'split', 'more'])
  hero(ctx, sheet, d)
  tabs(ctx, sheet, EDITOR.split, { icon: 'typescript', label: 'about.ts' }, true, ['split', 'more'])
  fill(ctx, C.border, EDITOR.side, EDITOR.split - 1, W - EDITOR.side, 1)
  const cy = EDITOR.split + EDITOR.tabs + EDITOR.crumbs / 2 + 2
  let bx = EDITOR.side + 24
  for (const part of ['voanhduy1710', 'src']) {
    bx = put(ctx, part, bx, cy, `400 17px ${UI}`, C.muted) + 14
    chevron(ctx, bx, cy, false)
    bx += 14
  }
  icon(ctx, sheet, 'typescript', bx + 8, cy, 18)
  bx = put(ctx, 'about.ts', bx + 24, cy, `400 17px ${UI}`, C.muted) + 14
  chevron(ctx, bx, cy, false)
  put(ctx, 'me', bx + 14, cy, `400 17px ${UI}`, C.muted)

  // Status bar.
  const sy = bottom + EDITOR.status / 2
  fill(ctx, C.side, 0, bottom, W, EDITOR.status)
  fill(ctx, C.border, 0, bottom, W, 1)
  fill(ctx, C.accent, 0, bottom, 48, EDITOR.status)
  icon(ctx, sheet, 'remote', 24, sy, 21)
  const small = `400 17px ${UI}`
  icon(ctx, sheet, 'branch', 70, sy, 19)
  let lx = put(ctx, 'main*', 84, sy, small, C.status) + 30
  icon(ctx, sheet, 'sync', lx, sy, 19)
  lx += 40
  for (const n of ['error', 'warning'] as const) {
    icon(ctx, sheet, n, lx, sy, 19)
    lx = put(ctx, '0', lx + 15, sy, small, C.status) + 22
  }
  ctx.textAlign = 'right'
  icon(ctx, sheet, 'bell', W - 26, sy, 19)
  let rx = W - 54
  for (const t of [e.goLive, '{ } TypeScript', 'CRLF', 'UTF-8', e.spaces]) {
    ctx.font = small
    const w = ctx.measureText(t).width
    put(ctx, t, rx, sy, small, C.status)
    rx -= w + 24
    if (t === e.goLive) {
      icon(ctx, sheet, 'golive', rx + 9, sy, 19)
      rx -= 22
    }
  }
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
}

/** The code pane (line numbers, code, minimap) over the painted window. */
export function paintCode(ctx: Ctx, lines: CodeLine[]) {
  const y0 = EDITOR.split + EDITOR.tabs + EDITOR.crumbs
  const x0 = EDITOR.side
  fill(ctx, C.editor, x0, y0, SCREEN_W - x0, SCREEN_H - EDITOR.status - y0)
  const active = Math.max(lines.length - 1, 0)
  // The line being typed has the editor's thin frame.
  ctx.strokeStyle = '#303030'
  ctx.lineWidth = 2
  ctx.strokeRect(CODE.x - 8, CODE.top + active * CODE.lineH - CODE.font * 0.98, SCREEN_W - EDITOR.minimap - CODE.x, CODE.lineH)
  ctx.font = `400 ${CODE.font}px ${MONO}`
  // Code goes on a fixed character grid, so the caret position is known without measuring.
  const squeeze = CODE_CH / (ctx.measureText('MMMMMMMMMM').width / 10)
  ctx.textAlign = 'right'
  for (let i = 0; i < Math.min(CODE_ROWS, Math.max(lines.length, 1)); i++) {
    ctx.fillStyle = i === active ? '#cccccc' : '#6e7681'
    ctx.fillText(String(i + 1), CODE.x - 34, CODE.top + i * CODE.lineH)
  }
  ctx.textAlign = 'left'
  const mx = SCREEN_W - EDITOR.minimap + 8
  lines.slice(0, CODE_ROWS).forEach((line, i) => {
    ctx.save()
    ctx.translate(CODE.x, CODE.top + i * CODE.lineH)
    ctx.scale(squeeze, 1)
    let col = 0
    for (const tok of line) {
      ctx.fillStyle = SYNTAX[tok.c]
      ctx.fillText(tok.t, (col * CODE_CH) / squeeze, 0)
      col += tok.t.length
    }
    ctx.restore()
    // Minimap: the same line, about a pixel and a half per character.
    col = 0
    ctx.globalAlpha = 0.6
    for (const tok of line) {
      const lead = tok.t.length - tok.t.trimStart().length
      fill(ctx, SYNTAX[tok.c], mx + (col + lead) * 1.35, y0 + 10 + i * 5, Math.max(tok.t.trim().length * 1.35 - 1, 0), 3)
      col += tok.t.length
    }
    ctx.globalAlpha = 1
  })
}

export function paintCaret(ctx: Ctx, lines: CodeLine[]) {
  const c = caretAt(lines)
  fill(ctx, '#aeafad', c.x, c.y, c.w, c.h)
}
