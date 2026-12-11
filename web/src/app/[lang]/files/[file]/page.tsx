import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { CodeView } from '@/components/CodeView'
import { loadContent } from '@/lib/content'
import { LANGS } from '@/lib/content/types'
import { isLang, languageAlternates } from '@/lib/i18n/paths'
import { ui } from '@/lib/i18n/ui'
import { ALL_REPO_FILES, repoFileBySlug, WORKFLOW_BADGE_URL, WORKFLOW_DIRS, WORKFLOW_FILE, WORKFLOW_RUNS_URL } from '@/lib/repoFiles'
import { readRepoFile } from '@/lib/repoFileText'

/**
 * One read-only page per allow-listed config file and language, prerendered with the file's contents as of the
 * build. Next passes the parent `[lang]` params when it has them. An unknown lang or file (e.g. `.env`) gets
 * notFound(): `dynamicParams = false` is rejected while `cacheComponents` is on.
 */
export async function generateStaticParams({ params }: { params?: { lang?: string } } = {}) {
  const langs = LANGS.filter((l) => params?.lang === undefined || params.lang === l)
  return langs.flatMap((lang) => ALL_REPO_FILES.map((f) => ({ lang, file: f.slug })))
}

/** Like the project pages: every file page is prerendered, so a blocking navigation is fine. */
export const instant = false

export async function generateMetadata({ params }: PageProps<'/[lang]/files/[file]'>): Promise<Metadata> {
  const { lang, file: slug } = await params
  const file = repoFileBySlug(slug)
  if (!isLang(lang) || !file) return {}
  return { title: `${file.name} – ${loadContent(lang).header.name}`, alternates: languageAlternates(`/files/${slug}`) }
}

export default async function RepoFilePage({ params }: PageProps<'/[lang]/files/[file]'>) {
  const { lang, file: slug } = await params
  const file = repoFileBySlug(slug)
  if (!isLang(lang) || !file) notFound()
  const workflow = file.slug === WORKFLOW_FILE.slug
  return (
    <CodeView
      root="voanhduy1710"
      dirs={workflow ? WORKFLOW_DIRS : []}
      name={file.name}
      icon={file.icon}
      syntax={file.syntax}
      text={readRepoFile(file)}
      banner={workflow ? <WorkflowStatus lang={lang} /> : undefined}
    />
  )
}

/** The workflow's last run on `main` (GitHub's live badge) and what it does, linking to its runs. */
function WorkflowStatus({ lang }: { lang: 'en' | 'vi' }) {
  const t = ui(lang)
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-y border-vsc-border bg-vsc-sidebar px-[0.94rem] py-2 font-ui text-(length:--ui-text-sm) text-vsc-muted">
      <a href={WORKFLOW_RUNS_URL} target="_blank" rel="noopener noreferrer" className="flex shrink-0 items-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- GitHub's live SVG badge, not an optimisable image */}
        <img src={WORKFLOW_BADGE_URL} alt={t.workflowBadgeAlt} height={20} className="h-5 w-auto" />
      </a>
      <span className="min-w-0 flex-1">{t.workflowSummary}</span>
      <a href={WORKFLOW_RUNS_URL} target="_blank" rel="noopener noreferrer" className="shrink-0 text-vsc-link hover:underline">
        {t.workflowRuns} ↗
      </a>
    </div>
  )
}
