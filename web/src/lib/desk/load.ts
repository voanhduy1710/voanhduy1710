import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { loadCertificateNumbers } from '@/lib/certificateManifest'
import { loadContent } from '@/lib/content'
import type { Lang } from '@/lib/content/types'
import { loadCvHtml } from '@/lib/cv/html'
import { buildNav } from '@/lib/nav'
import { withAnalyses } from '@/lib/projectAnalyses'
import { deskDataFrom, type DeskData } from './data'
import { editorChrome } from './editor'

/** Server-only: the desk's data for a language, from the synced README content. */
export function loadDeskData(lang: Lang): DeskData {
  const content = loadContent(lang)
  const certPdfs = loadCertificateNumbers()
  // The same tree as the 2D view's explorer (src/app/[lang]/layout.tsx).
  const nav = buildNav(lang, withAnalyses(lang, content.projects), content.certifications, certPdfs, content.cvHref[lang])
  return deskDataFrom(content, lang, {
    certPdfs,
    cv: loadCvHtml(lang),
    editor: editorChrome(lang, nav, content.header.name),
    // Only pictures of `/desk/...` are asked for. Spelled out, so the build does not pack all of public/ into this page.
    hasFile: (publicPath) => existsSync(join(process.cwd(), 'public', 'desk', ...publicPath.split('/').slice(2))),
  })
}
