/**
 * Screenshots and a frame-rate probe of the 3D desk, with the locally installed Chrome (playwright-core, no browser
 * download; Playwright's own temporary profile is deleted when the browser closes).
 *
 *   npx tsx scripts/desk-shots.ts [baseUrl] [outDir] [--only=<name,...>]
 *
 * Default base URL http://localhost:3000, output `desk-shots` in the system's temporary folder. Shots: home at 1440 / 768 / 390 / 320 px wide
 * (en), home vi, every camera stop (1440), the live editor on
 * another file, the four places on the wall, the languages, a large certificate, the cat standing and being petted, four of the window views. Names starting with `perf` measure instead: WebGL renderer,
 * frames per second (typing, idle, camera flight) and bytes downloaded. Prints console errors and warnings.
 */
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { chromium, type Page } from 'playwright-core'
import { PLACES } from '../src/lib/desk/places'
import { VIEW_IDS, WINDOW_KEY, type ViewId } from '../src/lib/desk/views'

const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',')
const BASE = args[0] ?? 'http://localhost:3000'
const OUT = resolve(args[1] ?? resolve(tmpdir(), 'desk-shots'))

const STOPS = ['about', 'projects', 'skills', 'pipelines', 'certificates', 'languages', 'cv', 'contact', 'cat', 'window'] as const

async function waitForDesk(page: Page) {
  await page.waitForSelector('.desk-ready', { timeout: 30_000 })
  await page.waitForTimeout(2500)
}

async function main() {
  mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-webgpu'],
  })
  const errors: string[] = []
  const want = (name: string) => !only || only.includes(name)
  const shot = async (name: string, width: number, height: number, path: string, prep?: (p: Page) => Promise<void>, mobile = false, view?: ViewId) => {
    if (!want(name)) return
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile })
    if (view) await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [WINDOW_KEY, view] as const)
    const page = await ctx.newPage()
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${name}] ${m.text()}`)
    })
    page.on('pageerror', (e) => errors.push(`[${name}] pageerror ${e.message}`))
    await page.goto(`${BASE}${path}`, { waitUntil: 'load' })
    if (path.includes('view=desk')) await waitForDesk(page)
    else await page.waitForTimeout(1500)
    if (prep) await prep(page)
    await page.screenshot({ path: resolve(OUT, `${name}.png`) })
    console.log(`shot ${name}`)
    await ctx.close()
  }

  await shot('home-1440', 1440, 900, '/en?view=desk')
  await shot('home-vi-1440', 1440, 900, '/vi?view=desk')
  await shot('home-768', 768, 1024, '/en?view=desk', undefined, true)
  await shot('home-390', 390, 844, '/en?view=desk', undefined, true)
  await shot('home-320', 320, 640, '/en?view=desk', undefined, true)
  for (const s of STOPS) {
    await shot(`stop-${s}-1440`, 1440, 900, `/en?view=desk#${s}`, async (p) => p.waitForTimeout(2500))
  }
  const editorOn = (p: Page) => p.waitForSelector('.desk-live[data-on]', { timeout: 30_000 }).then(() => p.waitForTimeout(700))
  const inEditor = (href: string) => async (p: Page) => {
    await editorOn(p)
    const f = p.frameLocator('.desk-live iframe')
    if (p.viewportSize()!.width < 768) await f.locator('button[aria-controls="explorer"]').first().tap()
    await f.locator(`#explorer a[href="${href}"]`).click()
    await p.waitForTimeout(2500)
  }
  await shot('editor-file-1440', 1440, 900, '/en?view=desk#about', inEditor('/en/readme'))
  await shot('stop-about-390', 390, 844, '/en?view=desk#about', editorOn, true)
  await shot('editor-file-390', 390, 844, '/en?view=desk#about', inEditor('/en/readme'), true)
  for (const p of PLACES) {
    const at = `#${p.stop}/${p.part}`
    await shot(`place-${p.part}-1440`, 1440, 900, `/en?view=desk${at}`, async (q) => q.waitForTimeout(2500))
    await shot(`place-${p.part}-1024`, 1024, 768, `/en?view=desk${at}`, async (q) => q.waitForTimeout(2500))
    await shot(`place-${p.part}-vi-390`, 390, 844, `/vi?view=desk${at}`, async (q) => q.waitForTimeout(2500), true)
    await shot(`place-${p.part}-320`, 320, 568, `/en?view=desk${at}`, async (q) => q.waitForTimeout(2500), true)
  }
  await shot('stop-languages-vi-390', 390, 844, '/vi?view=desk#languages', async (p) => p.waitForTimeout(2500), true)
  await shot('stop-languages-320', 320, 568, '/en?view=desk#languages', async (p) => p.waitForTimeout(2500), true)
  await shot('certificate-1440', 1440, 900, '/en?view=desk#certificates/1', async (p) => p.waitForTimeout(2000))
  await shot('certificate-390', 390, 844, '/en?view=desk#certificates/1', async (p) => p.waitForTimeout(2000), true)
  await shot('certificate-vi-320', 320, 568, '/vi?view=desk#certificates/4', async (p) => p.waitForTimeout(2000), true)
  await shot('stop-certificates-390', 390, 844, '/en?view=desk#certificates', async (p) => p.waitForTimeout(2500), true)
  const petted = async (p: Page) => {
    await p.waitForTimeout(2500)
    await p.locator('.desk-panel .desk-primary').click()
    await p.waitForTimeout(2100)
  }
  await shot('cat-petted-1440', 1440, 900, '/en?view=desk#cat', petted)
  await shot('cat-petted-390', 390, 844, '/en?view=desk#cat', petted, true)
  await shot('stop-projects-390', 390, 844, '/en?view=desk#projects', async (p) => p.waitForTimeout(2500), true)
  await shot('stop-cv-vi-390', 390, 844, '/vi?view=desk#cv', async (p) => p.waitForTimeout(2500), true)
  await shot('stop-cv-390', 390, 844, '/en?view=desk#cv', async (p) => p.waitForTimeout(2500), true)
  await shot('stop-skills-390', 390, 844, '/en?view=desk#skills', async (p) => p.waitForTimeout(2500), true)
  await shot('stop-skills-1024', 1024, 768, '/vi?view=desk#skills', async (p) => p.waitForTimeout(2500))
  await shot('stop-skills-vi-320', 320, 568, '/vi?view=desk#skills', async (p) => p.waitForTimeout(2500), true)
  await shot('stop-contact-390', 390, 844, '/en?view=desk#contact', async (p) => p.waitForTimeout(2500), true)
  // The contact form asking for an email or a phone number (nothing is sent).
  const askReach = async (p: Page) => {
    await p.waitForTimeout(2500)
    const form = p.locator('.desk-panel form')
    await form.locator('[name=name]').fill('Test')
    await form.locator('textarea').fill('A message without a way to answer.')
    await form.locator('button[type=submit]').click()
    await p.waitForTimeout(400)
  }
  await shot('contact-form-1440', 1440, 900, '/en?view=desk#contact', askReach)
  await shot('contact-form-vi-320', 320, 640, '/vi?view=desk#contact', askReach, true)
  // The views outside: all twelve from the window, seven from the overview, the picker on phones.
  for (const v of VIEW_IDS) await shot(`window-${v}-1440`, 1440, 900, '/en?view=desk#window', async (p) => p.waitForTimeout(1500), false, v)
  for (const v of ['halong', 'fuji', 'aurora', 'neon', 'cappadocia', 'santorini', 'petra'] as const) await shot(`home-${v}-1440`, 1440, 900, '/en?view=desk', undefined, false, v)
  await shot('window-picker-vi-320', 320, 568, '/vi?view=desk#window', async (p) => p.waitForTimeout(1500), true, 'petra')
  await shot('window-picker-390', 390, 844, '/en?view=desk#window', async (p) => p.waitForTimeout(1500), true, 'hoian')
  // The 2D view, on request (`--only=2d-1440,2d-390`).
  if (only) await shot('2d-1440', 1440, 900, '/en')
  if (only) await shot('2d-390', 390, 844, '/vi', undefined, true)

  // Frame rate, renderer and download size (bytes on the wire, cold cache).
  for (const [name, width, height, mobile, tier] of [
    ['perf', 1440, 900, false, 'high'],
    ['perf-low', 1440, 900, false, 'low'],
    ['perf-phone', 390, 844, true, 'low'],
  ] as const) {
    if (!want(name)) continue
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile })
    const page = await ctx.newPage()
    const cdp = await ctx.newCDPSession(page)
    await cdp.send('Network.enable')
    const urls = new Map<string, string>()
    const size = { scene: 0, script: 0, other: 0 }
    cdp.on('Network.responseReceived', (e) => urls.set(e.requestId, e.response.url))
    let counting = true
    cdp.on('Network.loadingFinished', (e) => {
      if (!counting) return
      const u = urls.get(e.requestId) ?? ''
      size[u.includes('/desk/') ? 'scene' : /\.js(\?|$)/.test(u) ? 'script' : 'other'] += e.encodedDataLength
    })
    const t0 = Date.now()
    await page.goto(`${BASE}/en?view=desk&quality=${tier}`, { waitUntil: 'load' })
    await page.waitForSelector('.desk-ready', { timeout: 30_000 })
    const readyMs = Date.now() - t0
    counting = false
    await page.waitForTimeout(1500)
    // A string, so the bundler's helpers do not leak into the page.
    const probe = (seconds: number) =>
      page.evaluate(`new Promise((done) => {
        const gaps = []
        let last = performance.now()
        const start = last
        const tick = (t) => {
          gaps.push(t - last)
          last = t
          if (t - start < ${seconds * 1000}) requestAnimationFrame(tick)
          else {
            gaps.sort((a, b) => a - b)
            done({ fps: Math.round((gaps.length / (t - start)) * 10000) / 10, p95ms: Math.round(gaps[Math.floor(gaps.length * 0.95)] * 10) / 10 })
          }
        }
        requestAnimationFrame(tick)
      })`)
    const renderer = await page.evaluate(`(() => {
      const gl = document.createElement('canvas').getContext('webgl2')
      const ext = gl && gl.getExtension('WEBGL_debug_renderer_info')
      return gl && ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown'
    })()`)
    const typing = await probe(6)
    await page.waitForTimeout(6000)
    const idle = await probe(10)
    // While the camera flies to a stop and back.
    await page.click('.desk-nav button:nth-of-type(3)')
    const flight = await probe(3)
    const canvas = await page.evaluate(`(() => { const c = document.querySelector('.desk-canvas canvas'); return c.width + 'x' + c.height })()`)
    const kb = Object.fromEntries(Object.entries(size).map(([k, v]) => [k, Math.round(v / 1024)]))
    console.log(name, JSON.stringify({ renderer, canvas, readyMs, typing, idle, flight, kb, totalKB: Object.values(kb).reduce((x, y) => x + y, 0) }))
    await ctx.close()
  }
  await browser.close()
  console.log(`in ${OUT}`)
  console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'no console errors')
}

main().catch((e: unknown) => {
  console.error(e)
  process.exit(1)
})
