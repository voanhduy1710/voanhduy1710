import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadContent } from '@/lib/content'
import { loadProjectReadme } from '@/lib/projectReadmeManifest'
import { detailDifference, SAME_DETAIL } from './pictures'

/** SHA-256 of the earlier versions of the pictures. They must not come back. */
const OLD_VERSIONS = [
  'cb187db8d6f472fbab7a880dce5c3526d9636d9b3812d0e53b310db39d4d5c64',
  '05d59d61ed0d7557f0d60d97003929c1162b6858fd9a0bfc4c5455dbfb53fabd',
  'fd63c0230b6499398cf3b77f7162cfaeb081cfa7df8fb801d568ef4a88690789',
  'd8ce0b666bfb8047f48880c7ec2dfea5a8bb699e487186839643caf8bac48241',
]

describe('booking project', () => {
  it('has no old version of its pictures anywhere in the public folder', () => {
    const files = readdirSync('public', { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && /\.(png|jpe?g|webp)$/i.test(f.name))
    expect(files.length).toBeGreaterThan(20)
    for (const f of files) {
      const path = join(f.parentPath, f.name)
      expect(OLD_VERSIONS, path).not.toContain(createHash('sha256').update(readFileSync(path)).digest('hex'))
    }
  })

  it.each(['en', 'vi'] as const)('links to its repository and its live demo in %s; its text and pictures come from this project', (lang) => {
    const p = loadContent(lang).projects.find((x) => x.slug === 'atino-booking')!
    expect(p.repoUrl).toBe('https://github.com/voanhduy1710/Atino-booking-webapp')
    expect(p.liveUrl).toBe('https://demo-booking-vad.vercel.app')
    const readme = loadProjectReadme('atino-booking', lang)!
    expect(readme.lang).toBe(lang)
    expect(readme.markdown).toBe(readFileSync(join('stored-readmes/atino-booking', lang === 'vi' ? 'READMEVN.md' : 'README.md'), 'utf8'))
  })

  it('its page shows the four clean pictures of the previews folder', async () => {
    const { images, repoUrl } = loadProjectReadme('atino-booking')!
    expect(repoUrl).toBeUndefined()
    expect(images).toEqual([1, 2, 3, 4].map((n) => `web/public/previews/Atino-booking-webapp/Preview_${n}.png.webp`))
    for (const i of images) {
      const sample = i.replace(/^web\//, '').replace(/\.webp$/, '')
      expect(await detailDifference(join('public/content/project-readmes/atino-booking', i), sample), i).toBeLessThan(SAME_DETAIL)
    }
  })
})
