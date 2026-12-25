import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BadgeChip } from '@/components/BadgeChip'
import { IDE_IDS } from '@/lib/ide'

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}

const read = (file: string) => readFileSync(file, 'utf8')
const block = (css: string, selector: string) => css.slice(css.indexOf(`${selector} {`)).split('}')[0]
const vars = (css: string) => Object.fromEntries([...css.matchAll(/(--vsc-[\w-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]))
const base = vars(block(read('src/app/globals.css'), ':root'))

describe.each(IDE_IDS)('text on the accent colour in the %s look', (ide) => {
  const look = { ...base, ...(ide === 'vscode' ? {} : vars(block(read('src/app/ide-themes.css'), `[data-ide='${ide}']`))) }
  it.each(['--vsc-accent', '--vsc-remote-hover'])('%s: at least 4.5', (background) => {
    expect(contrast(look[background], look['--vsc-accent-text'])).toBeGreaterThanOrEqual(4.5)
  })
})

it('a badge takes the text colour that reads better on it', () => {
  for (const color of ['#4c1d95', '#3776ab', '#f97316', '#22c55e', '#ff4b4b', '#0ea5e9', '#ffffff', '#000000']) {
    const text = /color:(#[0-9a-f]{6})"/.exec(renderToStaticMarkup(<BadgeChip badge={{ label: '', message: 'x', color }} />))![1]
    const other = text === '#ffffff' ? '#1f1f1f' : '#ffffff'
    expect(contrast(color, text), color).toBeGreaterThanOrEqual(contrast(color, other))
  }
})
