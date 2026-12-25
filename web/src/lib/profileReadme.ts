import { existsSync, readFileSync } from 'node:fs'
import { contentPath } from './contentDir'
import { assetUrl, SITE_PUBLIC_PREFIX } from './content/assets'
import { README_FILES } from './content/index'
import type { Lang } from './content/types'
import { profileReadmeHref } from './nav'
import { cachedBySyncedFiles } from './syncedCache'

/**
 * The profile README (the repo's own `README.md` on /en, `READMEVN.md` on /vi) shown in-site as a markdown preview at
 * `/{lang}/readme`, the page the explorer's README row opens. Rendered by the project README renderer (same sanitiser);
 * this module only says where its repo-relative images and links go.
 */

/** The profile repo (where README.md / READMEVN.md live); used to resolve the README's repo-relative paths. */
export const PROFILE_REPO_URL = 'https://github.com/voanhduy1710/voanhduy1710'

export { profileReadmeHref }

/** Files the content sync copies to `public/content/` (or that the site serves from `web/public/`). */
const ASSET = /\.(png|jpe?g|gif|svg|webp|avif|pdf)$/i
const README_OF: Record<string, Lang> = { 'readme.md': 'en', 'readmevn.md': 'vi' }

/** Written by the content sync into content/: the README pictures (`web/public/...`) that have a small WebP copy. */
export const README_IMAGES_MANIFEST = 'readme-images.json'
/** Folder of those copies under public/content/ and in their address. */
export const README_IMAGES_DIR = 'readme-images'
/** `web/public/logos/Docker.png` -> `readme-images/logos/Docker.png.webp`. */
export const readmeImageCopy = (path: string) => `${README_IMAGES_DIR}/${path.slice(SITE_PUBLIC_PREFIX.length)}.webp`

const smallCopies = cachedBySyncedFiles(
  () => (existsSync(contentPath(README_IMAGES_MANIFEST)) ? [contentPath(README_IMAGES_MANIFEST)] : []),
  (): ReadonlySet<string> => {
    const file = contentPath(README_IMAGES_MANIFEST)
    return new Set(existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as string[]) : [])
  },
)

/**
 * Served URL of a repo-relative image of the profile README: its small copy when the sync made one
 * (scripts/sync-readme-images.ts), else `web/public/logos/Google Cloud Run.png` -> `/logos/Google%20Cloud%20Run.png` (the
 * site's own public folder), other image files -> the synced `/content/...` copy. Anything else is dropped.
 */
export function profileReadmeImageUrl(path: string): string | undefined {
  if (smallCopies().has(path)) return assetUrl(readmeImageCopy(path))
  return ASSET.test(path) ? assetUrl(path) : undefined
}

/**
 * Where a repo-relative link of the profile README goes: `README.md` / `READMEVN.md` -> that language's in-site
 * preview, a PDF / image (the CV) -> its synced `/content/...` copy (or `web/public/X` -> `/X`); anything else has no
 * page on the site, so it is plain text (`null`). Absolute links (the project repos on GitHub) are not affected.
 */
export function profileReadmeLinkTarget(path: string): string | null {
  const readme = README_OF[path.toLowerCase()]
  if (readme) return profileReadmeHref(readme)
  return ASSET.test(path) ? assetUrl(path) : null
}

const loadPair = cachedBySyncedFiles(
  () => [contentPath(README_FILES.en), contentPath(README_FILES.vi)],
  (): Record<Lang, string> => ({
    en: readFileSync(contentPath(README_FILES.en), 'utf8'),
    vi: readFileSync(contentPath(README_FILES.vi), 'utf8'),
  }),
)

/** The synced profile README text for `lang` (`content/README.md` or `content/READMEVN.md`). */
export function loadProfileReadme(lang: Lang): string {
  return loadPair()[lang]
}
