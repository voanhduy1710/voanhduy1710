/**
 * Writes the small WebP textures of the right monitor's demo cards: the app's login screen where the first README preview would
 * say little at that size (COVERS), else that first preview
 * -> `public/desk/previews/<slug>.webp` (800 px wide). Run after changing the previews:  npx tsx scripts/desk-thumbs.ts
 * (needs synced content). Certificate textures come from scripts/render-cert-thumbs.py.
 */
import { mkdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import sharp from 'sharp'
import { loadContent } from '../src/lib/content'
import { demoThumbPath, pickDemos } from '../src/lib/desk/data'

const WEB = resolve(__dirname, '..')
const REPO = resolve(WEB, '..')
const PREVIEWS = 'web/public/previews/Other-private-repo-previews'
const COVERS: Readonly<Record<string, string>> = {
  'qandastudy-booking': `${PREVIEWS}/1. QandaStudy-booking-webapp/Preview_1.png`,
  'atino-approval-web': `${PREVIEWS}/2. Atino-tong-hop-approval-web/Preview_1.png`,
}

async function main() {
  const demos = pickDemos(loadContent('en').projects)
  mkdirSync(join(WEB, 'public', 'desk', 'previews'), { recursive: true })
  for (const p of demos) {
    const pick = COVERS[p.slug] ?? p.images[0]?.src
    if (!pick) {
      console.warn(`${p.slug}: no usable preview picture, skipped`)
      continue
    }
    const src = join(REPO, pick)
    const out = join(WEB, 'public', demoThumbPath(p.slug))
    await sharp(src).resize({ width: 800, withoutEnlargement: true }).webp({ quality: 78 }).toFile(out)
    console.log(`${p.slug}: ${pick} -> public${demoThumbPath(p.slug)} (${Math.round(statSync(out).size / 1024)} KB)`)
  }
}

main().catch((e: unknown) => {
  console.error(e)
  process.exit(1)
})
