/**
 * Writes the desk's icon sheets (see src/lib/desk/icons.ts for the order of the cells):
 *   public/desk/editor-icons.webp  the site's own editor icons, for the left monitor
 *   public/desk/skills.webp        the emblem of each README tech-stack logo, for the skills on the wall and the panel
 * Run after changing an icon or a logo:  npx tsx scripts/desk-icons.tsx
 */
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createElement as h, type FunctionComponent, type ReactElement, type SVGProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import sharp from 'sharp'
import * as I from '../src/components/shell/icons'
import { cellAt, EDITOR_ICONS, EDITOR_SHEET, SKILL_LOGOS, SKILL_SHEET, type EditorIcon } from '../src/lib/desk/icons'

const PUBLIC = resolve(__dirname, '..', 'public')
type Svg = FunctionComponent<SVGProps<SVGSVGElement>>

/** Icons that take the text colour, with the colour they have in the editor. */
const LINE: Partial<Record<EditorIcon, [Svg, string]>> = {
  files: [I.FilesIcon, '#ffffff'],
  search: [I.SearchIcon, '#868686'],
  source: [I.SourceControlIcon, '#868686'],
  run: [I.RunDebugIcon, '#868686'],
  extensions: [I.ExtensionsIcon, '#868686'],
  github: [I.GitHubMarkIcon, '#868686'],
  account: [I.AccountIcon, '#868686'],
  settings: [I.SettingsIcon, '#868686'],
  sidebar: [I.LayoutSidebarIcon, '#9d9d9d'],
  panel: [I.LayoutPanelIcon, '#9d9d9d'],
  secondary: [I.LayoutSecondaryIcon, '#9d9d9d'],
  minimize: [I.MinimizeIcon, '#aeaeae'],
  restore: [I.RestoreIcon, '#aeaeae'],
  close: [I.WindowCloseIcon, '#cccccc'],
  chevron: [I.ChevronIcon, '#9d9d9d'],
  changes: [I.OpenChangesIcon, '#9d9d9d'],
  split: [I.SplitEditorIcon, '#9d9d9d'],
  more: [I.MoreIcon, '#9d9d9d'],
  remote: [I.RemoteIcon, '#ffffff'],
  branch: [I.BranchIcon, '#a8a8a8'],
  sync: [I.SyncIcon, '#a8a8a8'],
  error: [I.ErrorIcon, '#a8a8a8'],
  warning: [I.WarningIcon, '#a8a8a8'],
  golive: [I.GoLiveIcon, '#a8a8a8'],
  bell: [I.BellIcon, '#a8a8a8'],
  download: [I.DownloadIcon, '#14172a'],
}
const FOLDER_OPEN = new Set(['public', 'src', 'works'])

const draw = (el: ReactElement, color: string) => {
  const svg = renderToStaticMarkup(el).replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"').replaceAll('currentColor', color)
  return sharp(Buffer.from(svg), { density: 600 })
}

function editorIcon(name: EditorIcon) {
  const line = LINE[name]
  if (line) return draw(h(line[0]), line[1])
  if (name === 'vscode') return sharp(join(PUBLIC, 'vscode_icon.webp'))
  if (name === 'claude') return sharp(Buffer.from(readFileSync(join(PUBLIC, 'logos', 'ide', 'claude.svg'))), { density: 600 })
  if (name === 'chatgpt') return sharp(Buffer.from(readFileSync(join(PUBLIC, 'logos', 'ide', 'chatgpt.svg'), 'utf8').replaceAll('currentColor', '#e7e7e7')), { density: 600 })
  if (name.startsWith('folder-')) {
    const key = name.slice(7) as keyof typeof I.FOLDERS
    return draw(h(I.FolderIcon, { folder: I.FOLDERS[key], open: FOLDER_OPEN.has(key) }), '#fff')
  }
  return draw(h(I.PageIcon, { icon: name as Parameters<typeof I.PageIcon>[0]['icon'] }), '#fff')
}

/** Logo files whose name differs from the README's, and the part that holds the emblem (left, top, right, bottom, 0..1). */
const LOGO: Record<string, { file?: string; box?: [number, number, number, number]; ink?: string }> = {
  TypeScript: { file: 'Typescript' },
  React: { box: [0, 0, 1, 0.745] },
  FastAPI: { box: [0, 0, 0.225, 1] },
  Supabase: { box: [0, 0, 0.225, 1] },
  Dagster: { box: [0, 0, 1, 0.53] },
  Selenium: { box: [0, 0, 0.29, 1] },
  Docker: { box: [0, 0, 1, 0.7] },
  'GitHub Actions': { file: 'Github Actions' },
  // White on transparent: dark ink, to be read on the light glass.
  Railway: { ink: '#1b1730' },
  Render: { box: [0, 0, 0.245, 1], ink: '#1b1730' },
  PostgreSQL: { file: 'Postgresql' },
  DuckDB: { box: [0, 0, 1, 0.675] },
  MySQL: { file: 'Mysql' },
  'Power BI': { file: 'PowerBI', box: [0, 0, 0.275, 1] },
  'Lark Suite': { file: 'Larksuite', box: [0, 0, 0.42, 1] },
}

async function emblem(name: string, size: number) {
  const { file = name, box, ink } = LOGO[name] ?? {}
  let img = sharp(join(PUBLIC, 'logos', `${file}.png`)).ensureAlpha()
  if (box) {
    const { width = 0, height = 0 } = await img.metadata()
    const [l, t, r, b] = [box[0] * width, box[1] * height, box[2] * width, box[3] * height].map(Math.round)
    img = img.extract({ left: l, top: t, width: r - l, height: b - t })
  }
  const cut = await sharp(await img.png().toBuffer()).trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 1 }).png().toBuffer()
  const fit = sharp(cut).resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
  if (!ink) return fit.png().toBuffer()
  const alpha = await fit.extractChannel('alpha').toBuffer()
  return sharp({ create: { width: size, height: size, channels: 3, background: ink } }).joinChannel(alpha).png().toBuffer()
}

async function sheet(names: readonly string[], s: { src: string; cols: number; cell: number }, pad: number, cell: (name: string, size: number) => Promise<Buffer>, quality: number) {
  const size = s.cell - pad * 2
  const rows = Math.ceil(names.length / s.cols)
  const input = await Promise.all(
    names.map(async (n, i) => {
      const at = cellAt(s, i)
      return { input: await cell(n, size), left: at.x + pad, top: at.y + pad }
    }),
  )
  const out = join(PUBLIC, s.src)
  const info = await sharp({ create: { width: s.cols * s.cell, height: rows * s.cell, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(input)
    .webp({ quality, alphaQuality: 100, effort: 6 })
    .toFile(out)
  console.log(`${s.src}: ${names.length} cells, ${info.width} x ${info.height}, ${Math.round(info.size / 1024)} KB`)
}

async function main() {
  await sheet(EDITOR_ICONS, EDITOR_SHEET, 2, (n, size) => editorIcon(n as EditorIcon).resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer(), 92)
  await sheet(SKILL_LOGOS, SKILL_SHEET, 5, emblem, 90)
}

main().catch((e: unknown) => {
  console.error(e)
  process.exit(1)
})
