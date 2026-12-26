import type { Lang } from '@/lib/content/types'
import { ui } from '@/lib/i18n/ui'
import { orderRootFiles, type Nav } from '@/lib/nav'
import type { EditorIcon } from './icons'

/** A row of the explorer on the left monitor. `open` is set for folders. */
export type EditorRow = { label: string; icon: EditorIcon; depth: number; open?: boolean; selected?: boolean }

/** What the left monitor shows around the code: the site's own editor window (the 2D view), as plain data. */
export type EditorChrome = {
  menu: string[]
  windowTitle: string
  explorer: string
  openEditors: string
  sections: string[]
  rows: EditorRow[]
  /** Number on the source control icon, as in the 2D view: how many projects there are. */
  badge: number
  tab: string
  download: string
  contact: string
  spaces: string
  goLive: string
}

/** The explorer tree as it stands when the site opens: `public` and `src / My works` open, the rest closed. */
export function editorRows(nav: Nav, t: { works: string; bi: string; certifications: string }): EditorRow[] {
  const file = (p: { label: string; icon: string }, depth: number): EditorRow => ({ label: p.label, icon: p.icon as EditorIcon, depth })
  return [
    { label: '.github', icon: 'folder-github', depth: 0, open: false },
    { label: 'public', icon: 'folder-public', depth: 0, open: true },
    ...nav.sections.map<EditorRow>((s) => ({ ...file(s, 1), ...(s.id === 'about' ? { icon: 'person', selected: true } : {}) })),
    { label: 'src', icon: 'folder-src', depth: 0, open: true },
    { label: t.works, icon: 'folder-works', depth: 1, open: true },
    ...nav.works.map((p) => file(p, 2)),
    { label: t.bi, icon: 'folder-bi', depth: 1, open: false },
    { label: t.certifications, icon: 'folder-certifications', depth: 1, open: false },
    ...orderRootFiles(file(nav.cv, 0), file(nav.readme, 0), nav.files.map((f) => ({ name: f.label, item: file(f, 0) }))),
  ]
}

export function editorChrome(lang: Lang, nav: Nav, name: string): EditorChrome {
  const t = ui(lang)
  return {
    menu: [...t.menuBar],
    windowTitle: `${name} - ${t.portfolio}`,
    explorer: t.explorer,
    openEditors: t.openEditors,
    sections: [t.outline, t.timeline, t.scripts],
    rows: editorRows(nav, { works: t.folderWorks, bi: t.folderBi, certifications: t.folderCertifications }),
    badge: nav.projects.length,
    tab: t.navAbout,
    download: t.downloadCv,
    contact: t.navContact,
    spaces: t.spaces,
    goLive: t.goLive,
  }
}
