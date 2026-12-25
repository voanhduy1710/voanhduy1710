/**
 * Small WebP copies of the logos and previews the profile README shows, for the site's own README page. GitHub shows the
 * originals from the same folders, so those stay as they are; some logos are 4,000 px wide for a picture drawn 40 px high.
 */
import { SITE_PUBLIC_PREFIX } from '../src/lib/content/assets'

const CONVERT_EXT = /\.(png|jpe?g)$/i
const LOGOS = `${SITE_PUBLIC_PREFIX}logos/`
/** Logos are drawn 40 px high; twice that for sharp screens. Previews: the page is at most 900 px wide. */
const LOGO_HEIGHT = 80
const PREVIEW_WIDTH = 1600

export type ReadmeImage = { path: string; data: Buffer }

async function small(path: string, data: Buffer): Promise<Buffer> {
  const { default: sharp } = await import('sharp')
  const size = path.startsWith(LOGOS) ? { height: LOGO_HEIGHT } : { width: PREVIEW_WIDTH }
  return sharp(data).resize({ ...size, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer()
}

/** `path`: as in the README (`web/public/...`). A picture that cannot be converted, or would not get smaller, has no copy: the page then shows the original. */
export async function readmeImages(paths: readonly string[], read: (path: string) => Promise<Buffer>, warn: (message: string) => void): Promise<ReadmeImage[]> {
  const made = await Promise.all(
    paths
      .filter((p) => p.startsWith(SITE_PUBLIC_PREFIX) && CONVERT_EXT.test(p))
      .map(async (path): Promise<ReadmeImage[]> => {
        const original = await read(path)
        try {
          const data = await small(path, original)
          return data.length > 0 && data.length < original.length ? [{ path, data }] : []
        } catch (e) {
          warn(`Warning: no small copy of the README picture ${path}: ${(e as Error).message}`)
          return []
        }
      }),
  )
  return made.flat()
}
