import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import sharp from 'sharp'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { STORED_READMES_DIR } from '@/lib/projectReadme/source'
import { CERTIFICATES_LIST_URL } from '../../scripts/sync-certificates'
import { syncContent } from '../../scripts/sync-content'
import { detailDifference, SAME_DETAIL } from '../pictures'

vi.setConfig({ testTimeout: 30_000 })

const profile = (title: string) => `# Profile

<!-- section: projects -->
## Projects

### Apps

<!-- project: atino-booking -->
#### ${title}
<!-- /section -->
`

const temps: string[] = []
afterEach(async () => {
  await Promise.all(temps.splice(0).map((d) => rm(d, { recursive: true, force: true })))
})
const tempDir = async () => {
  const d = await mkdtemp(join(tmpdir(), 'sync-stored-'))
  temps.push(d)
  return d
}
const put = (root: string, rel: string, data: string | Buffer) => {
  mkdirSync(dirname(join(root, rel)), { recursive: true })
  writeFileSync(join(root, rel), data)
}

async function setUp(title: string) {
  const [from, out] = [await tempDir(), await tempDir()]
  put(from, 'README.md', profile(title))
  put(from, 'READMEVN.md', '# Hồ sơ\n')
  put(from, '.gitignore', '/x\n')
  put(from, '.github/workflows/ci.yml', 'name: ci\n')
  const picture = await sharp({ create: { width: 640, height: 400, channels: 3, background: '#336699' } }).png().toBuffer()
  put(out, 'public/previews/App/Preview_1.png', picture)
  put(out, `${STORED_READMES_DIR}/atino-booking/README.md`, '# Booking\n\n![One](web/public/previews/App/Preview_1.png)\n')
  put(out, `${STORED_READMES_DIR}/atino-booking/READMEVN.md`, '# Đặt lịch\n\n![Một](web/public/previews/App/Preview_1.png)\n')
  const calls: string[] = []
  const fetchImpl = (async (url: string | URL | Request) => {
    calls.push(String(url))
    return String(url) === CERTIFICATES_LIST_URL ? new Response('[]') : new Response('404: Not Found', { status: 404 })
  }) as typeof fetch
  return { from, out, calls, fetchImpl, picture }
}

describe('projects whose README is stored in this project', () => {
  // The second title: the stored text also wins while the profile README still names a repository.
  it.each(['Booking Web App', '[Booking Web App](https://github.com/o/gone)'])('sync "%s" without asking any project repository', async (title) => {
    const { from, out, calls, fetchImpl, picture } = await setUp(title)
    const result = await syncContent({ source: 'local', profilePath: from, outDir: out, fetchImpl, warn: (m) => expect.fail(m) })
    expect(result.projectReadmes).toEqual([{ slug: 'atino-booking', images: 1, vi: true }])
    expect(calls.filter((u) => u !== CERTIFICATES_LIST_URL)).toEqual([])
    const served = 'web/public/previews/App/Preview_1.png.webp'
    expect(JSON.parse(readFileSync(join(out, 'content/project-readmes.json'), 'utf8'))).toEqual({ 'atino-booking': { images: [served], vi: true } })
    expect(readFileSync(join(out, 'content/project-readmes/atino-booking.vi.md'), 'utf8')).toMatch(/^# Đặt lịch/)
    const copy = join(out, 'public/content/project-readmes/atino-booking', served)
    expect(await detailDifference(readFileSync(copy), picture)).toBeLessThan(SAME_DETAIL)
  })

  it('a missing picture of a stored README fails the sync: both belong to this project', async () => {
    const { from, out, fetchImpl } = await setUp('Booking Web App')
    put(out, `${STORED_READMES_DIR}/atino-booking/README.md`, '# Booking\n\n![One](web/public/previews/App/Gone.png)\n')
    await expect(syncContent({ source: 'local', profilePath: from, outDir: out, fetchImpl, warn: () => {} })).rejects.toThrow(/atino-booking.*Gone\.png/)
  })

  it('a project with neither a stored README nor a repository fails with a clear message', async () => {
    const { from, out, fetchImpl } = await setUp('Booking Web App')
    await rm(join(out, STORED_READMES_DIR), { recursive: true })
    await expect(syncContent({ source: 'local', profilePath: from, outDir: out, fetchImpl, warn: () => {} })).rejects.toThrow(
      /project atino-booking: .*stored-readmes\/atino-booking/,
    )
  })
})
