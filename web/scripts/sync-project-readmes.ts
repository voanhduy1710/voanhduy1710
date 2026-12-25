/**
 * Full READMEs of every project (My works and BI) for the content sync. Each project's README location comes from its
 * `repoUrl` (the profile README's `####` heading link; see src/lib/projectReadme/source.ts), so there is no list to
 * keep in step. Same in local and github content modes (those repos are never local).
 *
 *   - A project whose README is stored in this project (`<outDir>/stored-readmes/<slug>/`, see STORED_READMES_DIR) needs no
 *     request at all: text and pictures (`web/public/...`) are read from here. It is for projects without a public
 *     repository, and it wins when the profile README still names one. A missing picture fails the sync.
 *   - README: raw.githubusercontent.com, then the jsDelivr CDN; if neither serves it the sync fails naming both.
 *   - READMEVN.md (the Vietnamese README in the same folder, for /vi): same sources, optional. Missing (404 on both)
 *     is fine and silent; any other failure warns. Either way /vi then shows the English README.
 *   - Repo-relative images either README shows (deduped, downloaded once and shared by both) (markdown `![]()`, `<img src>`): downloaded from the same sources. One that cannot
 *     be fetched, escapes the repo, is not a raster image, or would take the project past its image budget is skipped
 *     with a warning (the page drops it): it belongs to another repo and must not break this site's build.
 *   - PNG/JPEG images are converted to WebP (max 1600 px wide, quality 82) with sharp and saved as `<path>.webp`; GIFs
 *     (animation) and already-WebP/AVIF files are kept. If sharp fails on a file the original bytes are kept with a
 *     warning (the build never fails for this). The image budget counts the converted size.
 *   - shields.io badges and other absolute images are never downloaded: the page renders badges as native chips and
 *     other images as links (no third-party image request at runtime).
 *   - Analytics projects only (the README's second group; see projectGroups.ts): the repo files their analyses link to
 *     (`[6. SQL_questions.md](6.%20SQL_questions.md)`) are downloaded too, so the analysis page shows them in-page
 *     instead of linking to GitHub. Only links inside an analysis section (see projectReadme/analyses.ts), inside the
 *     repo, to an allow-listed text type (`.md`, `.gs`, `.js`, `.ts`, `.sql`, `.py`; never a README), at most
 *     MAX_LINKED_FILES files of LINKED_FILE_MAX_BYTES each. One that cannot be fetched is skipped with a warning.
 */
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { SITE_PUBLIC_PREFIX } from '../src/lib/content/assets'
import { findSection } from '../src/lib/content/markers'
import { parseProjects } from '../src/lib/content/parse/projects'
import { splitGroups } from '../src/lib/projectGroups'
import { linkedFiles, splitAnalyses } from '../src/lib/projectReadme/analyses'
import { relativeImagePaths } from '../src/lib/projectReadme/render'
import { rawSources, readmeSource, readmeViPath, STORED_READMES_DIR, type ReadmeSource } from '../src/lib/projectReadme/source'
import { attempt, firstWorking } from './sync-certificates'

const HEADERS = { 'User-Agent': 'voanhduy1710-portfolio-sync' }
/** Images served from the site's own origin: raster only (an SVG opened directly could run script). */
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|avif)$/i
/** Max bytes of README images per project; images past it are skipped with a warning. */
export const IMAGE_BUDGET = 5 * 1024 * 1024

/** Linked repo files (analytics projects): at most this many per project, each at most this big. */
export const MAX_LINKED_FILES = 20
export const LINKED_FILE_MAX_BYTES = 512 * 1024

/** Raster formats re-encoded as WebP. GIF is kept (animation); WebP/AVIF are already compact. */
const CONVERT_EXT = /\.(png|jpe?g)$/i

export type ImageConverter = (data: Buffer) => Promise<Buffer>

/** Default converter: sharp, longest side capped at 1600 px wide (never enlarged), WebP quality 82. */
export const convertWithSharp: ImageConverter = async (data) => {
  const { default: sharp } = await import('sharp')
  return sharp(data).resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer()
}

export type ProjectReadme = {
  slug: string
  /** Absent for a stored README. */
  repoUrl?: string
  markdown: Buffer
  /** The repo's READMEVN.md next to the README, if it has one. */
  markdownVi?: Buffer
  /** Downloaded images, keyed by the path they are served under (a converted `x.png` is `x.png.webp`). */
  images: { path: string; data: Buffer }[]
  /** Analytics projects: the allow-listed repo files their analyses link to (repo path, bytes). */
  files: { path: string; data: Buffer }[]
}

/** Repo paths of the allow-listed files the analysis sections of these READMEs link to, in order, deduped. */
export function analysisFilePaths(markdowns: readonly string[], src: ReadmeSource): string[] {
  const out: string[] = []
  for (const md of markdowns) {
    for (const s of splitAnalyses(md)?.sections ?? []) for (const p of linkedFiles(s.body, src)) if (!out.includes(p)) out.push(p)
  }
  return out
}

/** A README text (`path` in the repo): GitHub raw, then jsDelivr; an empty body counts as a failed source. */
async function downloadReadme(fetchImpl: typeof fetch, slug: string, src: ReadmeSource, path = src.path): Promise<Buffer> {
  const read = async (r: Response) => {
    const data = Buffer.from(await r.arrayBuffer())
    if (data.length === 0) throw new Error('the README is empty')
    return data
  }
  const what = `the README of project ${slug} (${src.owner}/${src.repo} @ ${src.ref}: ${path})`
  return firstWorking(fetchImpl, what, rawSources(src, path).map((s) => ({ ...s, headers: HEADERS, read })))
}

/** READMEVN.md, or undefined: silently when every source answers 404 (no translation), with a warning otherwise. */
async function downloadReadmeVi(
  fetchImpl: typeof fetch,
  slug: string,
  src: ReadmeSource,
  warn: (message: string) => void,
): Promise<Buffer | undefined> {
  const path = readmeViPath(src)
  try {
    return await downloadReadme(fetchImpl, slug, src, path)
  } catch (e) {
    const message = (e as Error).message
    // firstWorking names one failure per source: all of them a 404 means the repo simply has no translation.
    const allMissing = (message.match(/ returned HTTP 404 \(/g) ?? []).length === rawSources(src, path).length
    if (!allMissing) warn(`Warning: project ${slug}: no Vietnamese README, /vi shows the English one: ${message}`)
    return undefined
  }
}

/** One image's bytes from the first source that serves it, or the failed attempts. */
async function downloadImage(fetchImpl: typeof fetch, src: ReadmeSource, path: string): Promise<Buffer | string> {
  const failures: string[] = []
  for (const s of rawSources(src, path)) {
    const res = await attempt(fetchImpl, s.url, HEADERS)
    if (typeof res === 'string') {
      failures.push(`${s.label} ${res}`)
      continue
    }
    let data: Buffer
    try {
      data = Buffer.from(await res.arrayBuffer())
    } catch (e) {
      // e.g. the request timed out while the body was still arriving: try the next source.
      failures.push(`${s.label} body failed: ${(e as Error).message}`)
      continue
    }
    if (data.length > 0) return data
    failures.push(`${s.label} empty body`)
  }
  return failures.join(', ')
}

/** The analytics project's linked files (see the header), each skipped with a warning when it cannot be used. */
async function downloadLinkedFiles(
  fetchImpl: typeof fetch,
  slug: string,
  src: ReadmeSource,
  markdowns: string[],
  warn: (message: string) => void,
): Promise<ProjectReadme['files']> {
  const paths = analysisFilePaths(markdowns, src)
  for (const p of paths.slice(MAX_LINKED_FILES)) warn(`Warning: project ${slug}: skipped linked file ${p}: more than ${MAX_LINKED_FILES} files`)
  const wanted = paths.slice(0, MAX_LINKED_FILES)
  const fetched = await Promise.all(wanted.map((p) => downloadImage(fetchImpl, src, p)))
  const files: ProjectReadme['files'] = []
  wanted.forEach((path, i) => {
    const data = fetched[i]
    if (typeof data === 'string') return warn(`Warning: project ${slug}: skipped linked file ${path}: cannot fetch it (${data})`)
    if (data.length > LINKED_FILE_MAX_BYTES) {
      return warn(`Warning: project ${slug}: skipped linked file ${path}: larger than ${LINKED_FILE_MAX_BYTES / 1024} KB`)
    }
    files.push({ path, data })
  })
  return files
}

/** A README stored in this project, with its pictures from `<outDir>/public/`. */
async function readStored(outDir: string, slug: string, convert: ImageConverter): Promise<ProjectReadme> {
  const dir = join(outDir, STORED_READMES_DIR, slug)
  const markdown = await readFile(join(dir, 'README.md'))
  const markdownVi = existsSync(join(dir, 'READMEVN.md')) ? await readFile(join(dir, 'READMEVN.md')) : undefined
  const lists = [markdown, ...(markdownVi ? [markdownVi] : [])].map((m) => relativeImagePaths(m.toString('utf8'), readmeSource(undefined)))
  const paths = [...new Set(lists.flatMap((l) => l.paths))]
  const bad = [...lists.flatMap((l) => l.rejected), ...paths.filter((p) => !p.startsWith(SITE_PUBLIC_PREFIX) || !IMAGE_EXT.test(p))]
  if (bad.length > 0) throw new Error(`project ${slug}: a stored README may only show pictures under ${SITE_PUBLIC_PREFIX}: ${bad.join(', ')}`)
  const images = await Promise.all(
    paths.map(async (path) => {
      const data = await readFile(join(outDir, 'public', path.slice(SITE_PUBLIC_PREFIX.length))).catch((e: Error) => {
        throw new Error(`project ${slug}: cannot read the picture ${path} of its stored README: ${e.message}`)
      })
      if (!CONVERT_EXT.test(path)) return { path, data }
      const webp = await convert(data)
      return webp.length > 0 && webp.length < data.length ? { path: `${path}.webp`, data: webp } : { path, data }
    }),
  )
  return { slug, markdown, ...(markdownVi && { markdownVi }), images, files: [] }
}

async function fetchOne(
  fetchImpl: typeof fetch,
  project: { slug: string; repoUrl?: string },
  warn: (message: string) => void,
  convert: ImageConverter,
  analytics = false,
  outDir?: string,
): Promise<ProjectReadme> {
  if (outDir !== undefined && existsSync(join(outDir, STORED_READMES_DIR, project.slug, 'README.md'))) {
    return readStored(outDir, project.slug, convert)
  }
  if (project.repoUrl === undefined) {
    throw new Error(`project ${project.slug}: its title links to no repository and there is no ${STORED_READMES_DIR}/${project.slug}/README.md`)
  }
  let src: ReadmeSource
  try {
    src = readmeSource(project.repoUrl)
  } catch (e) {
    throw new Error(`project ${project.slug}: ${(e as Error).message}`)
  }
  const [markdown, markdownVi] = await Promise.all([
    downloadReadme(fetchImpl, project.slug, src),
    downloadReadmeVi(fetchImpl, project.slug, src, warn),
  ])
  // Images of both READMEs (normally the same ones), each path once: downloaded once, served to both languages.
  const lists = [markdown, ...(markdownVi ? [markdownVi] : [])].map((m) => relativeImagePaths(m.toString('utf8'), src))
  const paths = [...new Set(lists.flatMap((l) => l.paths))]
  const rejected = [...new Set(lists.flatMap((l) => l.rejected))]
  const skip = (what: string, why: string) => warn(`Warning: project ${project.slug}: skipped README image ${what}: ${why}`)
  for (const r of rejected) skip(r, 'the path is outside the repo or not a valid file name')

  const wanted = paths.filter((p) => IMAGE_EXT.test(p))
  for (const p of paths) if (!IMAGE_EXT.test(p)) skip(p, 'not a PNG/JPEG/GIF/WebP/AVIF image')
  const fetched = await Promise.all(wanted.map((p) => downloadImage(fetchImpl, src, p)))
  const prepared = await Promise.all(
    wanted.map(async (path, i): Promise<{ path: string; data: Buffer } | string> => {
      const data = fetched[i]
      if (typeof data === 'string') return data
      if (!CONVERT_EXT.test(path)) return { path, data }
      try {
        const webp = await convert(data)
        // Keep the original if re-encoding did not shrink it (or produced nothing).
        if (webp.length > 0 && webp.length < data.length) return { path: `${path}.webp`, data: webp }
      } catch (e) {
        warn(`Warning: project ${project.slug}: could not convert README image ${path} to WebP, keeping the original: ${(e as Error).message}`)
      }
      return { path, data }
    }),
  )
  const images: ProjectReadme['images'] = []
  const budget = IMAGE_BUDGET
  let used = 0
  wanted.forEach((path, i) => {
    const img = prepared[i]
    if (typeof img === 'string') return skip(path, `cannot fetch it (${img})`)
    if (used + img.data.length > budget) {
      return skip(path, `the project's README images would exceed ${budget / 1024 / 1024} MB`)
    }
    used += img.data.length
    images.push(img)
  })
  const texts = [markdown, ...(markdownVi ? [markdownVi] : [])].map((m) => m.toString('utf8'))
  const files = analytics ? await downloadLinkedFiles(fetchImpl, project.slug, src, texts, warn) : []
  return { slug: project.slug, repoUrl: project.repoUrl, markdown, ...(markdownVi && { markdownVi }), images, files }
}

/**
 * The READMEs (and their images) of all projects in `readme` (the EN profile README's text). A README
 * without a Projects section needs none (the full parse at build time reports the missing section). `outDir`: the web
 * folder with the stored READMEs.
 */
export async function fetchProjectReadmes(
  readme: string,
  readmeFile: string,
  fetchImpl: typeof fetch,
  warn: (message: string) => void = (m) => console.warn(`\x1b[33m${m}\x1b[0m`),
  convert: ImageConverter = convertWithSharp,
  outDir?: string,
): Promise<ProjectReadme[]> {
  const section = findSection(readme, 'projects')
  if (section === undefined) return []
  const projects = parseProjects(section, readmeFile)
  const analytics = new Set(splitGroups(projects).analytics.map((p) => p.slug))
  return Promise.all(projects.map((p) => fetchOne(fetchImpl, p, warn, convert, analytics.has(p.slug), outDir)))
}
