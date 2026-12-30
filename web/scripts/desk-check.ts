/**
 * Behaviour checks of the 3D desk in the locally installed Chrome, against a running server:
 *
 *   npx tsx scripts/desk-check.ts [baseUrl] [--part=layout|input|editor|certs|places|languages|cat|window|storage|motion|fallback|links|views|resize|doll|phone|page]
 *
 * Every request that is not a GET is blocked and reported, so nothing can be sent (contact form, chat, sign-in). The part
 * `views` goes between the 2D page and the desk (button, Back, Forward, reload, languages), `resize` changes the window's size,
 * `doll` looks for the owner's figure beside the cup, `phone` draws the desk with the antialiasing of an Android phone (desk-phone-gl.js), and
 * `page` looks at the 2D page itself: what it loads, what search engines see, its contact form.
 * Prints one line per check and exits 1 when any fails. The parts are independent and can run side by side.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PerspectiveCamera, Vector3 } from 'three'
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright-core'
import sharp from 'sharp'
import { META } from '../src/components/desk/scene/meta'
import { LANGUAGES, SPOTS } from '../src/components/desk/pins'
import { DOLL, mugMarks } from '../src/lib/desk/layout3d'
import { PLACES } from '../src/lib/desk/places'
import { belowWall, fitDistance, fovFor, homeStop, panelOffset, placeStop, placeView, STOPS as VIEWS, stopPosition, type Stop } from '../src/lib/desk/stops'
import { VIEW_IDS, viewText, viewTexture, WINDOW_KEY } from '../src/lib/desk/views'

const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const BASE = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'http://localhost:3000'
/** `--part=layout,input`: only these. */
const ONLY = process.argv.find((a) => a.startsWith('--part='))?.slice(7).split(',')
const GPU = ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11']
const STOPS = ['about', 'projects', 'skills', 'pipelines', 'certificates', 'languages', 'cv', 'contact', 'cat', 'window'] as const

let failed = 0
let done = 0
const check = (name: string, ok: boolean, info: unknown = '') => {
  done++
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info !== '' && !ok ? ` -> ${JSON.stringify(info)}` : ''}`)
}

async function open(browser: Browser, path: string, opts: BrowserContextOptions = {}, desk = true) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts })
  const page = await ctx.newPage()
  const problems: string[] = []
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  page.on('pageerror', (e) => problems.push(e.message))
  await ctx.route('**/*', (r) => {
    if (r.request().method() === 'GET' || r.request().method() === 'HEAD') return r.continue()
    problems.push(`blocked ${r.request().method()} ${r.request().url()}`)
    return r.abort()
  })
  await page.goto(BASE + path, { waitUntil: 'load' })
  if (desk) await page.waitForSelector('.desk-ready', { timeout: 40_000 })
  return { ctx, page, problems }
}

const stopOf = (page: Page) => page.evaluate(() => location.hash.slice(1))
/** Where the focus is, by id or label name: text alone cannot tell a panel heading from the button that opened it. */
const focusId = (page: Page) => page.evaluate(() => document.activeElement?.id || (document.activeElement as HTMLElement | null)?.dataset.pin || document.activeElement?.tagName)
const focused = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.innerText?.trim() || document.activeElement?.tagName)

/** Every size, both languages: nothing spills sideways, the panel is on screen and scrollable, no console errors. */
async function layout(browser: Browser) {
  for (const [w, h] of [[1440, 900], [768, 1024], [390, 844], [390, 664], [375, 667], [360, 640], [320, 640], [320, 568]] as const) {
    await Promise.all((['en', 'vi'] as const).map(async (lang) => {
      const mobile = w < 900
      const { ctx, page, problems } = await open(browser, `/${lang}?view=desk`, { viewport: { width: w, height: h }, isMobile: mobile, hasTouch: mobile })
      const tag = `${w}x${h} ${lang}`
      const spill = () =>
        page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>('.desk-top *, .desk-pin, .desk-panel, .desk-panel *, .desk-hint')]
            .filter((e) => {
              const s = getComputedStyle(e)
              const r = e.getBoundingClientRect()
              if (r.right < -5000) return false // the form's spam trap is parked off screen on purpose
              return s.visibility !== 'hidden' && r.width > 0 && (r.left < -1 || r.right > innerWidth + 1)
            })
            .map((e) => `${e.className || e.tagName}: ${e.textContent?.slice(0, 30)}`)
            .slice(0, 4),
        )
      const nav = await page.locator('.desk-nav button, .desk-nav a').evaluateAll((els, min) => els.map((e) => e.getBoundingClientRect()).filter((r) => r.top >= 0 && r.bottom <= innerHeight && r.height >= min).length, mobile ? 44 : 30)
      check(`${tag}: all 8 navigation items on screen and big enough`, nav === 8, nav)
      const gh = await page.locator('.desk-nav .desk-gh').evaluate((e: HTMLAnchorElement) => [e.href, e.target, e.rel, e.getAttribute('aria-label')])
      check(`${tag}: GitHub link in the menu, named, in a new tab`, /^https:\/\/github\.com\/[\w-]+$/.test(gh[0] ?? '') && gh[1] === '_blank' && /noopener/.test(gh[2] ?? '') && /GitHub/.test(gh[3] ?? ''), gh)
      const s0 = await spill()
      check(`${tag}: home fits`, s0.length === 0, s0)
      // Every label can be tapped: clear of the header and of each other, nothing in front of its middle.
      await page.waitForTimeout(300)
      const pins = await page.evaluate(() => {
        const head = Math.max(...['.desk-nav', '.desk-who'].map((q) => document.querySelector(q)?.getBoundingClientRect().bottom ?? 0))
        const shown = [...document.querySelectorAll<HTMLElement>('.desk-pin')].filter((e) => getComputedStyle(e).visibility !== 'hidden').map((e) => ({ id: e.dataset.pin ?? '', e, r: e.getBoundingClientRect() }))
        const bad = shown.filter(({ e, r }) => r.top < head || !e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))).map((p) => `${p.id} covered at ${Math.round(p.r.top)}, header ends at ${Math.round(head)}`)
        for (const [i, a] of shown.entries()) for (const b of shown.slice(i + 1)) if (a.r.left < b.r.right && b.r.left < a.r.right && a.r.top < b.r.bottom && b.r.top < a.r.bottom) bad.push(`${a.id} over ${b.id}`)
        return { ids: shown.map((p) => p.id), bad }
      })
      check(`${tag}: labels are free to tap, the window's too`, pins.bad.length === 0 && pins.ids.includes('window') && pins.ids.includes('skills'), pins)
      for (const stop of STOPS) {
        await page.evaluate((s) => void (location.hash = s), stop)
        await page.waitForTimeout(450)
        const p = await page.locator('.desk-panel').boundingBox()
        const s1 = await spill()
        const inside = !!p && p.x >= 0 && p.y >= 0 && p.x + p.width <= w + 1 && p.y + p.height <= h + 1
        const text = (await page.locator('.desk-panel-body').innerText()).trim().length
        check(`${tag}: ${stop} panel fits and has text`, inside && s1.length === 0 && text > 20, { p, s1, text })
        if (stop === 'cv') {
          await page.waitForSelector('.desk-cv .cv', { timeout: 60000 })
          const cv = await page.evaluate(() => {
            const sheet = document.querySelector('.desk-cv .cv') as HTMLElement
            const body = sheet.closest('.desk-panel-body') as HTMLElement
            return { heads: sheet.querySelectorAll('h2').length, jobs: sheet.querySelectorAll('.job').length, side: body.scrollWidth - body.clientWidth, scroll: body.scrollHeight > body.clientHeight, font: parseFloat(getComputedStyle(sheet.querySelector('.job li') as Element).fontSize), zoomed: sheet.offsetWidth }
          })
          const tall = !!p && p.height > h * (mobile ? 0.78 : 0.85)
          check(`${tag}: the whole CV, readable, nearly full height`, cv.heads >= 7 && cv.jobs >= 3 && cv.side <= 0 && cv.scroll && cv.font >= (cv.zoomed > 790 ? 12 : 14) && tall, { ...cv, p })
        }
        if (stop === 'window') {
          const cards = await page.locator('.desk-view').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).filter((r) => r.width >= 76 && r.height >= 60).length)
          const rows = await page.locator('.desk-view').evaluateAll((els) => [...els.reduce((m, e) => m.set(Math.round(e.getBoundingClientRect().top), (m.get(Math.round(e.getBoundingClientRect().top)) ?? 0) + 1), new Map<number, number>()).values()])
          check(`${tag}: twelve views to choose from, in even rows of ${w < 900 ? 3 : 4}`, cards === 12 && rows.every((n) => n === (w < 900 ? 3 : 4)), { cards, rows })
        }
      }
      check(`${tag}: no console errors`, problems.length === 0, problems)
      await ctx.close()
    }))
  }
}

/** Screen positions of points in the scene at a stop (a number: one of the places on the wall), once the camera stands still. */
async function onScreen(page: Page, at: Stop | number, points: (readonly [number, number, number])[], overview = false) {
  const { w, h, side, bottom: under, top, header, note } = await page.evaluate((free) => {
    const p = document.querySelector('.desk-panel') as HTMLElement
    const wide = innerWidth >= 900
    const note = p.hasAttribute('data-note')
    const menu = Math.round(document.querySelector('.desk-nav')?.getBoundingClientRect().bottom ?? 0)
    if (free) return { w: innerWidth, h: innerHeight, side: 0, bottom: 0, top: innerWidth >= 900 ? 0 : menu, header: menu, note: false }
    // The whole wall has a note under the menu and no panel.
    if (note) return { w: innerWidth, h: innerHeight, side: 0, bottom: 0, top: Math.round(p.getBoundingClientRect().bottom), header: menu, note }
    return { w: innerWidth, h: innerHeight, side: wide ? innerWidth - p.offsetLeft : 0, bottom: wide ? 0 : innerHeight - p.offsetTop, top: menu, header: Math.round(Math.max(menu, document.querySelector('.desk-who')?.getBoundingClientRect().bottom ?? 0)), note }
  }, overview)
  const bottom = note ? belowWall(w, h, top) : under
  const fov = fovFor(w / h)
  const off = panelOffset(w, h, { side, bottom, top })
  const stop = typeof at === 'number' ? placeView(at, fov, off.freeW, off.freeH, top / h, header / h) : at
  const cam = new PerspectiveCamera(fov, w / h, 0.1, 20)
  cam.position.set(...stopPosition(stop, fov, off.freeW, off.freeH))
  cam.lookAt(...(stop.look as [number, number, number]))
  cam.setViewOffset(w, h, off.x, off.y, w, h)
  cam.updateProjectionMatrix()
  cam.updateMatrixWorld()
  return points.map((p) => {
    const v = new Vector3(...p).project(cam)
    return [(v.x * 0.5 + 0.5) * w, (0.5 - v.y * 0.5) * h] as const
  })
}

/** Keyboard, focus, Back button, clicks on the 3D objects, contact form. */
async function input(browser: Browser) {
  const { ctx, page, problems } = await open(browser, '/en?view=desk')
  await page.keyboard.press('Tab')
  const order: (string | undefined)[] = []
  for (let i = 0; i < 18; i++) {
    order.push(await focused(page))
    await page.keyboard.press('Tab')
  }
  check('Tab reaches the navigation first, then the labels', order[0] === 'Projects' && order[7] === '2D' && order.includes('Live demos'), order)
  const outside = await page.evaluate(() => [...document.querySelectorAll('a,button,input')].filter((e) => !e.closest('[data-desk-overlay]') && !e.closest('[inert]')).length)
  const titles: string[] = []
  for (const h of ['pipeline', 'data-work', 'pipelines/retail', 'skills/retail', 'skills', 'languages']) {
    await page.evaluate((x) => void (location.hash = x), h)
    await page.waitForTimeout(250)
    titles.push(await page.locator('#desk-panel-title').innerText())
    while (await stopOf(page)) {
      await page.keyboard.press('Escape')
      await page.waitForTimeout(250)
    }
  }
  check('#pipeline, #data-work and #skills open the whole wall, a pipeline its own address', titles.join() === 'What I work with,What I work with,Data pipelines,Data pipelines,What I work with,Languages', titles)
  check('nothing under the desk can take focus', outside === 0, outside)
  await page.locator('.desk-nav button').nth(2).focus()
  const ring = await page.evaluate(() => getComputedStyle(document.activeElement as Element).outlineStyle)
  check('focus is visible', ring === 'solid', ring)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(300)
  check('Enter opens a stop and moves focus to the panel heading', (await stopOf(page)) === 'certificates' && (await focusId(page)) === 'desk-panel-title', [await stopOf(page), await focusId(page)])
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  check('Esc closes it and focus returns to the menu button', (await stopOf(page)) === '' && (await focusId(page)) === 'BUTTON' && (await focused(page)) === 'Certificates', [await stopOf(page), await focusId(page)])
  const depth = () => page.evaluate(() => history.length)
  const before = await depth()
  await page.locator('[data-pin=cat]').waitFor({ state: 'visible' }) // hidden until the camera has it in view again
  await page.locator('[data-pin=cat]').focus()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(300)
  check('a label opened by keyboard moves focus to the panel heading too', (await stopOf(page)) === 'cat' && (await focusId(page)) === 'desk-panel-title', [await stopOf(page), await focusId(page)])
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
  check('and focus returns to that label', (await focusId(page)) === 'cat', await focusId(page))
  for (const id of ['cv', 'contact', 'projects']) await page.locator('.desk-nav button', { hasText: { cv: /^CV$/, contact: 'Contact', projects: 'Projects' }[id] }).click()
  await page.locator('.desk-close').click()
  await page.waitForTimeout(400)
  check('opening, switching and closing panels adds at most one history entry', (await depth()) - before <= 1 && (await stopOf(page)) === '', [before, await depth()])
  await page.waitForTimeout(2600) // the camera is back, so every object is in view
  const names = await page.locator('.desk-pin > span').evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().width > 12 && getComputedStyle(e).visibility === 'visible').length)
  check('every label shows its name without hovering', names === STOPS.length - 1, names) // the pipelines and the languages have none, GitHub has one
  await page.locator('[data-pin=projects]').click()
  await page.waitForTimeout(2200)
  check('a label opens its stop', (await stopOf(page)) === 'projects')
  const popup = page.waitForEvent('popup', { timeout: 5000 }).catch(() => null)
  await page.mouse.click(300, 330)
  const pop = await popup
  check('second click on a demo card opens that demo', !!pop && /^https:\/\/demo-/.test(pop.url()), pop?.url())
  await pop?.close()
  await page.goBack()
  await page.waitForTimeout(2500)
  check('Back returns to the desk', (await stopOf(page)) === '' && !(await page.locator('.desk-away').count()))
  // Straight clicks on objects in the overview (positions at 1440 x 900).
  for (const [name, x, y] of [['cat', 505, 650], ['contact', 1185, 620], ['certificates', 1300, 260], ['about', 570, 460], ['skills', 545, 113], ['window', 290, 230], ['cv', 335, 735]] as const) {
    await page.mouse.click(x, y)
    await page.waitForTimeout(250)
    check(`clicking the object opens "${name}"`, (await stopOf(page)) === name, await stopOf(page))
    if (name === 'cat') {
      await page.waitForTimeout(500)
      check('one click only comes to the cat', (await page.locator('.desk-panel-body [role=status]').innerText()).includes('Fast asleep'))
    }
    if (name === 'certificates') {
      await page.waitForTimeout(2600)
      const [spot] = await onScreen(page, VIEWS.certificates, [[META.certs[3].x, META.certs[3].y, -0.7]])
      await page.mouse.click(...spot)
      check('clicking a framed certificate shows it large', await page.locator('dialog.desk-cert[open]').waitFor({ timeout: 5000 }).then(() => true, () => false))
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
      check('Escape closes only the large certificate', (await stopOf(page)) === 'certificates' && (await page.locator('dialog.desk-cert').count()) === 0, await stopOf(page))
    }
    if (name === 'contact') {
      // The logos on the mug, where the camera shows them once it has arrived.
      await page.waitForTimeout(2600)
      const links = await page.locator('.desk-channels a').evaluateAll((els) => els.map((e) => [e.getAttribute('data-channel'), (e as HTMLAnchorElement).href]))
      const spots = await onScreen(page, VIEWS.contact, mugMarks(links.length).map((m) => m.at))
      for (const [i, [id, href]] of links.entries()) {
        if (!/^http/.test(href ?? '')) continue // mail and phone would hand over to another program
        const pop = page.waitForEvent('popup', { timeout: 5000 }).catch(() => null)
        await page.mouse.click(spots[i][0], spots[i][1])
        const p = await pop
        const host = new URL(href ?? '').host.replace('www.', '')
        check(`the ${id} logo on the mug opens ${host}`, !!p && (p.url().includes(host) || p.url() === 'about:blank'), p?.url())
        await p?.close()
      }
      check('mail and phone are links in the panel', links.some((l) => l[1]?.startsWith('mailto:')) && links.some((l) => l[1]?.startsWith('tel:')), links.map((l) => l[0]))
    }
    if (name === 'cv') {
      await page.waitForSelector('.desk-cv .cv', { timeout: 60000 })
      check('clicking the paper shows the whole CV on the desk', (await page.locator('.desk-cv h2').count()) >= 7 && (await stopOf(page)) === 'cv')
      check('with the CV page, the PDF and the longer text about the work', (await page.locator('.desk-panel a[href$="/en/cv"]').isVisible()) && (await page.locator('.desk-panel a[download]').isVisible()) && (await page.locator('.desk-bullets li').count()) >= 3)
      await page.goBack()
      await page.waitForTimeout(500)
      check('Back closes the CV', (await stopOf(page)) === '' && !(await page.locator('.desk-away').count()))
      await page.waitForTimeout(2600)
      break
    }
    await page.keyboard.press('Escape')
    await page.waitForTimeout(2600)
  }
  const gh = page.waitForEvent('popup', { timeout: 5000 }).catch(() => null)
  await page.mouse.click(1297, 660)
  const profile = await gh
  check('the GitHub medallion on the desk opens the profile', !!profile && (/github\.com/.test(profile.url()) || profile.url() === 'about:blank'), profile?.url())
  await profile?.close()
  await page.goto(`${BASE}/en?view=desk#contact`, { waitUntil: 'load' })
  await page.waitForSelector('.desk-ready', { timeout: 40_000 })
  await page.waitForTimeout(400)
  const form = page.locator('.desk-panel form')
  const fields = await form.locator('input:visible, textarea:visible').count()
  await form.locator('input:visible').first().fill('Test')
  check('contact form is in the panel and takes typing (never sent)', fields === 6 && // with the spam trap, parked off screen
     (await form.locator('input[type=tel][name=phone]').isVisible()) && (await form.locator('input:visible').first().inputValue()) === 'Test' && (await form.locator('button[type=submit]').isVisible()), fields)
  // Refused in the browser, so nothing is sent: neither an email nor a phone number, then a wrong phone number.
  const message = page.locator('.desk-panel textarea')
  await message.fill('Is there somebody who can answer me?')
  await form.locator('button[type=submit]').click()
  check('neither email nor phone: one message at the fields, the focus on the first', (await form.getByText('Please leave an email or a phone number, so I can get back to you.').count()) === 1 && (await page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.name)) === 'email')
  await form.locator('[name=email]').fill('someone@example.com')
  await form.locator('[name=phone]').fill('123')
  await form.locator('button[type=submit]').click()
  check('a wrong phone number is told apart, even beside a good email', (await form.locator('[name=phone]').getAttribute('aria-invalid')) === 'true' && (await form.locator('[name=email]').getAttribute('aria-invalid')) === null && (await page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.name)) === 'phone')
  await message.fill('A long message that must not get lost')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
  await page.locator('.desk-nav button', { hasText: 'Contact' }).click()
  await page.waitForTimeout(300)
  check('Esc keeps the typed message', (await message.inputValue()) === 'A long message that must not get lost', await message.inputValue().catch(() => 'no field'))
  await page.locator('.desk-lang').click()
  await page.waitForURL(/\/vi/, { timeout: 8000 })
  await page.waitForSelector('.desk-ready', { timeout: 40_000 })
  check('language switch keeps the open stop', page.url().endsWith('#contact') && (await page.locator('#desk-panel-title').innerText()) === 'Liên hệ', page.url())
  check('the draft follows to the other language', (await message.inputValue()) === 'A long message that must not get lost')
  for (let i = 1; i <= 2; i++) {
    await page.locator('.desk-simple').click()
    await page.waitForTimeout(500)
    check(`desk to 2D (${i}): no error message, button back to the desk`, (await page.locator('.desk-failed').count()) === 0 && (await page.locator('.view-switch:visible').isVisible()))
    check(`desk to 2D (${i}): the focus is on the switch, now "3D"`, (await focused(page)) === '3D' && (await page.locator('.view-switch:visible').getAttribute('aria-label')) === 'Xem bản 3D', await focused(page))
    await page.locator('.view-switch:visible').click()
    await page.waitForSelector('.desk-ready', { timeout: 40_000 })
    check(`2D to desk (${i}): the focus is on the switch, now "2D"`, (await focused(page)) === '2D' && (await page.locator('.desk-simple').getAttribute('aria-label')) === 'Xem bản 2D', await focused(page))
    check(`2D to desk (${i}): the desk is up`, (await page.locator('[data-desk-overlay]').isVisible()) && (await page.locator('.desk-failed').count()) === 0)
  }
  await page.locator('.desk-simple').click()
  await page.waitForTimeout(400)
  check('the 2D view shows the full page', !(await page.locator('[data-desk-overlay]').isVisible()) && (await page.locator('#projects').isVisible()))
  await page.reload({ waitUntil: 'load' })
  await page.waitForTimeout(600)
  check('the 2D view stays after a reload', !(await page.locator('[data-desk-overlay]').isVisible()))
  await page.locator('.view-switch:visible').click()
  await page.waitForSelector('.desk-ready', { timeout: 40_000 })
  check('and the desk comes back from its button', await page.locator('[data-desk-overlay]').isVisible())
  check('no console errors, nothing sent', problems.length === 0, problems)
  await ctx.close()
}

const EDITOR_ON = '.desk-live[data-on]'
/** The live editor on the left monitor: mouse, keyboard and touch; it never keeps the visitor. */
async function editor(browser: Browser) {
  const { ctx, page, problems } = await open(browser, '/en?view=desk')
  check('the overview loads no editor', page.frames().length === 1, page.frames().length)
  await page.locator('[data-pin=about]').click()
  await page.waitForSelector(EDITOR_ON, { timeout: 30_000 })
  await page.waitForTimeout(500)
  const f = page.frameLocator('.desk-live iframe')
  const frame = () => page.frames().find((x) => x !== page.mainFrame()) as ReturnType<Page['mainFrame']>
  // Asked inside the frame: Playwright does not follow its history calls.
  const path = () => frame().evaluate(() => location.pathname).catch(() => '')
  const arrive = async (part: string | RegExp) => {
    for (let i = 0; i < 60; i++) {
      if (new RegExp(part).test(await path())) return true
      await page.waitForTimeout(250)
    }
    return false
  }
  const box = (await page.locator('.desk-live').boundingBox()) as { x: number; y: number; width: number; height: number }
  const bar = await page.locator('.desk-panel').boundingBox()
  check('it fills the monitor, and the small bar does not cover it', box.width > 1000 && box.y > 55 && !!bar && bar.y >= box.y + box.height, { box, bar })
  check('it has the two groups of the picture', (await f.locator('.lower-group').isVisible()) && (await f.locator('#about h1').isVisible()))
  // Files, folders, tabs.
  await f.locator('#explorer a[href="/en/readme"]').click()
  check('a file opens from the explorer', await arrive('/readme'), await path())
  await f.locator('#editor h1').first().waitFor()
  check('and the lower group makes room', (await f.locator('.lower-group').count()) === 0)
  const tabs = f.locator('nav[aria-label="Open editors"] a, nav[aria-label="Open Editors"] a')
  check('two tabs are open', (await tabs.count()) === 2, await tabs.count())
  // Where the screen lies: x, y and size. The arriving camera still creeps by hundredths of a pixel.
  const lies = async () => (/translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([\d.]+)\)/.exec((await page.locator('.desk-live').getAttribute('style')) ?? '') ?? []).slice(1).map(Number)
  const before = await lies()
  const pane = f.locator('#editor')
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5)
  await page.mouse.wheel(0, 600)
  await page.waitForTimeout(500)
  check('the wheel scrolls the file', (await pane.evaluate((e) => e.scrollTop)) > 200)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3, { steps: 8 })
  await page.mouse.up()
  await page.waitForTimeout(400)
  const after = await lies()
  check('dragging and scrolling in it does not move the camera', before.length === 3 && Math.hypot(after[0] - before[0], after[1] - before[1]) < 0.5 && Math.abs(after[2] - before[2]) < 0.001, { before, after })
  const rows = await f.locator('#explorer a:visible').count()
  await f.locator('#explorer button[aria-expanded=true]', { hasText: 'My works' }).click()
  await page.waitForTimeout(300)
  check('a folder folds', (await f.locator('#explorer a:visible').count()) < rows, rows)
  await tabs.first().click()
  check('tabs switch', await arrive(/\/en\/?$/), await path())
  await f.locator('nav[aria-label="Open editors"] button[aria-label*="README" i], nav[aria-label="Open Editors"] button[aria-label*="README" i]').first().click()
  await page.waitForTimeout(400)
  check('a tab closes', (await tabs.count()) === 1, await tabs.count())
  check('the hero buttons are there', (await f.locator('#about a[download]').isVisible()) && (await f.locator('#about a', { hasText: 'Contact Me' }).isVisible()))
  // Decoration does not react.
  const deco = await f.locator('[data-deco]').evaluateAll((els) => els.filter((e) => getComputedStyle(e).pointerEvents !== 'none').length)
  check('what is only drawn does not react', deco === 0 && (await f.locator('[data-deco]').count()) > 0, deco)
  // Its own menus take Escape first.
  await f.locator('button[aria-haspopup=menu]:visible').first().click()
  await page.waitForTimeout(250)
  const menu = await f.locator('[aria-haspopup=menu][aria-expanded=true]').count()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  check('Escape closes an open menu first', menu === 1 && (await stopOf(page)) === 'about' && (await f.locator('[aria-haspopup=menu][aria-expanded=true]').count()) === 0, [menu, await stopOf(page)])
  // The other language, only in there.
  await f.locator('a[hreflang=vi]:visible').first().click()
  check('EN/VI switches the editor', await arrive('/vi'), await path())
  check('the desk stays as it is', (await stopOf(page)) === 'about' && new URL(page.url()).pathname === '/en')
  await page.waitForTimeout(800)
  await f.locator('#explorer a:visible').first().focus()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
  check('Escape inside it leaves to the desk', (await stopOf(page)) === '')
  await page.waitForTimeout(900)
  check('and it is gone again', page.frames().length === 1, page.frames().length)
  // Back leaves too, however many files were opened; Tab gets out.
  await page.locator('[data-pin=about]').click()
  await page.waitForSelector(EDITOR_ON, { timeout: 30_000 })
  await f.locator('#explorer a[href="/en/readme"]').click()
  await arrive('/readme')
  await f.locator('#explorer a[href="/en/cv"], #explorer a[href*="/projects/"]').first().click()
  await page.waitForTimeout(800)
  await page.goBack()
  await page.waitForTimeout(700)
  check('one Back leaves, after two opened files', (await stopOf(page)) === '' && /\/en$/.test(new URL(page.url()).pathname), page.url())
  await page.waitForTimeout(700)
  await page.locator('[data-pin=about]').focus()
  await page.keyboard.press('Enter')
  await page.waitForSelector(EDITOR_ON, { timeout: 30_000 })
  await page.locator('.desk-panel button', { hasText: 'Back to the desk' }).focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Shift+Tab')
  const inside = await page.evaluate(() => document.activeElement?.tagName)
  let left = false
  for (let i = 0; i < 12 && !left; i++) {
    await page.keyboard.press('Tab')
    left = await page.evaluate(() => !!document.activeElement?.closest('.desk-panel'))
  }
  check('Tab goes into the editor and out of it again', inside === 'IFRAME' && left, [inside, left])
  await page.locator('.desk-more', { hasText: 'details' }).click()
  await page.waitForTimeout(400)
  check('the text about me is one click away', (await page.locator('.desk-panel-body').innerText()).length > 200)
  check('no console errors', problems.length === 0, problems)
  await ctx.close()

  for (const [w, h] of [[768, 1024], [390, 844], [360, 640], [320, 568]] as const) {
    const m = await open(browser, '/en?view=desk#about', { viewport: { width: w, height: h }, isMobile: true, hasTouch: true })
    await m.page.waitForSelector(EDITOR_ON, { timeout: 30_000 })
    await m.page.waitForTimeout(400)
    const b = (await m.page.locator('.desk-live').boundingBox()) as { x: number; y: number; width: number; height: number }
    const p = (await m.page.locator('.desk-panel').boundingBox()) as { y: number }
    check(`${w}x${h}: the editor fills the free part of the screen`, b.x >= 0 && b.width >= w * 0.9 && b.y + b.height <= p.y && b.height > h * 0.6, { b, p })
    const inner = m.page.frameLocator('.desk-live iframe')
    const spill = await inner.locator('body').evaluate(() => document.documentElement.scrollWidth - innerWidth)
    const cta = inner.locator('#about a', { hasText: 'Contact Me' })
    await cta.tap()
    await m.page.waitForTimeout(900)
    const y = await inner.locator('#editor').evaluate((e) => e.scrollTop)
    check(`${w}x${h}: it takes taps, nothing spills`, spill <= 0 && y > 100, { spill, y })
    await m.page.locator('.desk-more', { hasText: 'Back' }).tap()
    await m.page.waitForTimeout(400)
    check(`${w}x${h}: and lets go`, (await stopOf(m.page)) === '' && m.problems.length === 0, m.problems)
    await m.ctx.close()
  }
}

/** All certificates on the wall, each large in a dialog. */
async function certs(browser: Browser) {
  const { ctx, page, problems } = await open(browser, '/en?view=desk#certificates')
  const got: string[] = []
  page.on('request', (r) => r.url().includes('-large') && got.push(r.url()))
  await page.waitForTimeout(2600)
  const rows = await page.locator('[data-cert]').evaluateAll((els) => els.map((e) => [Number((e as HTMLElement).dataset.cert), e.textContent ?? ''] as const))
  check('the list has all certificates, the one in progress says so', rows.length === 8 && rows.filter(([, t]) => /In progress/.test(t)).length === 1, rows)
  check('large pictures are not fetched before one is opened', got.length === 0, got)
  const dialog = page.locator('dialog.desk-cert')
  const name = () => page.locator('#desk-cert-title').innerText()
  const spots = await onScreen(page, VIEWS.certificates, META.certs.map((c) => [c.x, c.y, -0.7] as const))
  const wrong: unknown[] = []
  for (const [i, [no, text]] of rows.entries()) {
    await page.mouse.click(...spots[i])
    await dialog.waitFor({ timeout: 4000 }).catch(() => {})
    const seen = (await dialog.count()) ? await name() : ''
    if (!text.includes(seen) || !seen || (await stopOf(page)) !== `certificates/${no}`) wrong.push([no, seen])
    await page.mouse.click(5, 450) // outside
    await page.waitForTimeout(250)
    if (await dialog.count()) wrong.push(`${no} still open`)
  }
  check('every frame on the wall opens its own certificate; a click outside closes it', wrong.length === 0, wrong)
  await page.locator('[data-cert="1"]').focus()
  await page.keyboard.press('Enter')
  await dialog.waitFor()
  await page.waitForTimeout(600)
  const img = await dialog.locator('img').evaluate((e: HTMLImageElement) => [e.naturalWidth, e.getBoundingClientRect().width])
  check('the picture is large and sharp', img[0] >= 1600 && img[1] > 700, img)
  check('with issuer, date, courses, verify link and PDF', /Issued by[\s\S]+Google[\s\S]+Date[\s\S]+2025[\s\S]+Completed[\s\S]+Courses/.test(await dialog.innerText()) && (await dialog.locator('a[target=_blank]').count()) === 2)
  for (let i = 0; i < 9; i++) await page.keyboard.press('Tab')
  // `BODY`: the browser's own bar has its turn between the last and the first control.
  check('the focus stays inside', await page.evaluate(() => document.activeElement === document.body || !!document.activeElement?.closest('dialog')))
  await page.keyboard.press('ArrowRight')
  check('the right arrow key shows the next', (await stopOf(page)) === 'certificates/2')
  await page.locator('dialog footer button').first().click()
  await page.locator('dialog footer button').first().click()
  check('previous goes round to the last, in progress: no date, no picture, no link', /in progress/i.test(await dialog.innerText()) && !/Date|Verify|PDF/.test(await dialog.innerText()) && (await dialog.locator('img').count()) === 0, await dialog.innerText())
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  check('Escape closes it, the focus is back on the row', (await stopOf(page)) === 'certificates' && (await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.cert)) === '1', await focused(page))
  await page.locator('[data-cert="2"]').click()
  await dialog.waitFor()
  await page.goBack()
  await page.waitForTimeout(400)
  check('Back closes the certificate and stays at the wall', (await stopOf(page)) === 'certificates' && (await dialog.count()) === 0, page.url())
  check('no console errors', problems.length === 0, problems)
  await ctx.close()
  for (const [w, h] of [[768, 1024], [390, 844], [375, 667], [320, 568]] as const) for (const lang of ['en', 'vi'] as const) {
    const m = await open(browser, `/${lang}?view=desk#certificates/2`, { viewport: { width: w, height: h }, isMobile: true, hasTouch: true })
    const d = m.page.locator('dialog.desk-cert')
    await d.waitFor({ timeout: 10_000 })
    await m.page.waitForTimeout(300)
    const fit = await d.evaluate((e) => ({ gap: e.querySelector('.desk-cert-facts')!.getBoundingClientRect().top - e.querySelector('.desk-cert-pic')!.getBoundingClientRect().bottom, box: e.querySelector('.desk-cert-box')?.getBoundingClientRect().toJSON() as DOMRect, side: [...e.querySelectorAll('*')].filter((x) => x.getBoundingClientRect().right > innerWidth + 1).length, small: [...e.querySelectorAll('button')].filter((b) => b.getBoundingClientRect().height < 40).length }))
    await d.locator('footer button').last().tap()
    const next = await stopOf(m.page)
    await d.locator('.desk-close').tap()
    await m.page.waitForTimeout(300)
    check(`${w}x${h} ${lang}: the large certificate fits and works by touch`, fit.gap >= 0 && fit.side === 0 && fit.small === 0 && fit.box.left >= 0 && fit.box.bottom <= h + 1 && next === 'certificates/3' && (await stopOf(m.page)) === 'certificates' && m.problems.length === 0, { fit, next, p: m.problems })
    await m.ctx.close()
  }
}

/** The free part of the screen at a stop: beside the panel or above it, and below the menu. */
const freePart = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector('.desk-panel') as HTMLElement
    const p = el.getBoundingClientRect()
    const top = document.querySelector('.desk-nav')?.getBoundingClientRect().bottom ?? 0
    if (el.hasAttribute('data-note')) return { right: innerWidth, bottom: innerHeight, top: p.bottom }
    return innerWidth >= 900 ? { right: p.left, bottom: innerHeight, top } : { right: innerWidth, bottom: p.top, top }
  })
const PLACE_IDS = PLACES.map((p) => `${p.stop}/${p.part}`)
/** The corners of what a place has to show: from the titles to the last line of the names, or the glass plate. */
const cornersOf = (i: number): [number, number, number][] => {
  const { look } = placeStop(i)
  if (i < 2) return [[look[0] - 0.46, 2.555, -0.65], [look[0] + 0.46, 1.975, -0.65]]
  return [[look[0] - META.pipes.w / 2, look[1] + META.pipes.h / 2, META.pipes.z], [look[0] + META.pipes.w / 2, look[1] - META.pipes.h / 2, META.pipes.z]]
}
/** Average brightness of a part of the picture. */
async function brightness(page: Page, x: number, y: number, w: number, h: number) {
  const png = (await page.screenshot({ clip: { x, y, width: w, height: h } })).toString('base64')
  return page.evaluate(async (src) => {
    const img = new Image()
    img.src = `data:image/png;base64,${src}`
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const g = c.getContext('2d') as CanvasRenderingContext2D
    g.drawImage(img, 0, 0)
    const d = g.getImageData(0, 0, c.width, c.height).data
    let sum = 0
    for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2]
    return sum / (d.length * 0.75)
  }, png)
}

/** The wall in two steps: a click anywhere shows all of it, the next one of its four places, whole and centred in the free part; one level back at a time; nothing darker. */
async function places(browser: Browser) {
  await Promise.all(([[1440, 900], [1024, 768], [800, 960], [390, 844], [320, 568]] as const).map(async ([w, h]) => {
    for (const lang of ['en', 'vi'] as const) {
      const touch = w < 768
      const { ctx, page, problems } = await open(browser, `/${lang}?view=desk`, { viewport: { width: w, height: h }, isMobile: touch, hasTouch: touch })
      const tag = `${w}x${h} ${lang}`
      await page.waitForTimeout(900)
      const home = homeStop(w / h)
      const press = (x: number, y: number) => (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y))
      // Titles, logos, plates and bare wall between them, as far as they are on this screen and not under the menu or a label.
      const wrong: string[] = []
      let seen = 0
      for (const [x, y] of [[-0.7, 2.29], [-0.44, 2.05], [0.12, 2.1], [0.6, 2.29], [0.45, 2.42], [-0.44, 1.815], [0.68, 1.815]] as const) {
        const [spot] = await onScreen(page, home, [[x, y, -0.66]], true)
        const free = await page.evaluate(([px, py]) => px > 2 && px < innerWidth - 2 && document.elementFromPoint(px, py)?.tagName === 'CANVAS', spot)
        if (!free) continue
        await press(...spot)
        await page.waitForTimeout(350)
        const at = await stopOf(page)
        if (at !== 'skills') wrong.push(`${x}/${y}: ${at}`)
        seen++
        await page.keyboard.press('Escape')
        await page.waitForTimeout(1900)
      }
      check(`${tag}: from the desk a click anywhere on the wall shows the whole wall (${seen} spots)`, wrong.length === 0 && seen >= (touch ? 2 : 4), wrong)
      await page.locator('.desk-nav button').nth(1).click()
      await page.waitForTimeout(2700)
      // On a busy PC the camera takes longer: go on when the frames stand still.
      await page.waitForFunction(() => { const now = [...document.querySelectorAll('.desk-spots button')].map((e) => e.getAttribute('style')).join(); const w = window as unknown as { was?: string }; const same = now !== '' && w.was === now; w.was = now; return same }, null, { polling: 400, timeout: 15000 })
      check(`${tag}: so does the menu entry`, (await stopOf(page)) === 'skills', await stopOf(page))
      // The whole wall: all four places in the free part, as large as it allows, each under a frame of its own and under nothing else.
      const all = await onScreen(page, VIEWS.skills, SPOTS.flatMap(({ x, y, z, w: sw, h: sh }) => [[x - sw / 2, y + sh / 2, z], [x + sw / 2, y - sh / 2, z]] as [number, number, number][]))
      const free = await freePart(page)
      const [x0, x1] = [Math.min(...all.map((q) => q[0])), Math.max(...all.map((q) => q[0]))]
      const [y0, y1] = [Math.min(...all.map((q) => q[1])), Math.max(...all.map((q) => q[1]))]
      // The bookshelf over the skills (scripts/desk-scene/shelf.py): the highest book, the board's lower edge and the end of the brackets, its two ends.
      const [books, board, brackets, left, right] = await onScreen(page, VIEWS.skills, [[0.12, 2.949, -0.59], [0.12, 2.662, -0.574], [0.12, 2.616, -0.74], [-0.91, 2.67, -0.574], [1.185, 2.67, -0.574]])
      const shelf = { top: books[1], board: board[1], end: brackets[1], x: left[0], r: right[0] }
      check(`${tag}: the whole wall is in view and as large as fits`, y0 > shelf.top && x0 >= 0 && x1 <= free.right && shelf.top >= free.top && y1 <= free.bottom && ((x1 - x0) / free.right > 0.9 || (y1 - shelf.top) / (free.bottom - free.top) > 0.85), { x0, x1, y0, y1, free })
      const frames = await page.locator('.desk-spots button').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { name: e.getAttribute('aria-label') ?? '', x: r.left, y: r.top, r: r.right, b: r.bottom, top: [0.1, 0.5, 0.9].every((k) => document.elementFromPoint(r.left + r.width * k, r.top + r.height / 2) === e) } }))
      const off = frames.map((f, i) => Math.max(Math.abs(f.x - all[i * 2][0]), Math.abs(f.y - all[i * 2][1]), Math.abs(f.r - all[i * 2 + 1][0]), Math.abs(f.b - all[i * 2 + 1][1])))
      check(`${tag}: a named frame lies exactly on each place, with nothing over it`, frames.length === 4 && frames.every((f) => f.name && f.top) && Math.max(...off) < 4 + w * 0.006, { frames, off })
      const reach = await page.locator('.desk-spots button').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); const x = r.left + r.width / 2; let n = 0; for (let y = Math.floor(r.top) - 20; y < r.bottom + 20; y++) if (document.elementFromPoint(x, y) === e) n++; return n }))
      const note = await page.evaluate(() => { const p = document.querySelector('.desk-panel') as HTMLElement; const r = p.getBoundingClientRect(); return { text: p.innerText, h: r.height, lines: [...p.querySelectorAll('h2, p')].reduce((n, e) => n + Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)), 0), x: r.left, r: innerWidth - r.right, y: r.top - Math.max(...['.desk-nav', '.desk-who'].map((q) => document.querySelector(q)?.getBoundingClientRect().bottom ?? 0)), buttons: p.querySelectorAll('button, a').length } })
      const gap = shelf.top - free.top
      const skills = Math.min(...frames.map((f) => f.y))
      const under = free.bottom - Math.max(...frames.map((f) => f.b))
      check(`${tag}: the wall hangs ${w / h < 1.2 ? 'close under the note' : 'in the middle under the note'}`, w / h < 1.2 ? gap >= 22 && gap <= 48 : Math.abs(gap - under) < h * 0.05, { gap, under })
      check(`${tag}: the bookshelf is whole, its brackets end above the frames of the skills, the gaps over and under it are about even`, shelf.x >= 0 && shelf.r <= free.right && shelf.end < skills - 3 && (w / h >= 1.2 || Math.abs(gap - (skills - shelf.board)) < 16), { shelf, skills, gap })
      check(`${tag}: only a short note between the menu and the wall, no panel`, note.h <= 104 && note.lines === 3 && /^(What I work with\s+Tech skills and two real data pipelines\.|Công nghệ tôi dùng\s)/.test(note.text) && note.y >= 0 && note.x >= 0 && note.r >= 0 && note.buttons === 1 && note.text.length < 130 && (lang === 'en' ? (touch ? /Tap/ : /Click/) : touch ? /Chạm/ : /Bấm/).test(note.text), note)
      check(`${tag}: a finger can hit every place`, frames.every((f) => f.r - f.x >= 44) && reach.every((n) => n >= 44), frames)
      check(`${tag}: no label is left on the wall`, (await page.locator('.desk-pin').evaluateAll((els) => els.filter((e) => getComputedStyle(e).visibility !== 'hidden').length)) === 0)
      const border = (i: number) => page.locator('.desk-spots button').nth(i).evaluate((e) => getComputedStyle(e).borderTopColor)
      if (!touch) {
        await page.mouse.move((frames[1].x + frames[1].r) / 2, (frames[1].y + frames[1].b) / 2)
        await page.waitForTimeout(400)
        const [over, rest] = [await border(1), await border(0)]
        check(`${tag}: the place under the pointer lights up, the others do not`, over !== rest, [over, rest])
        await page.mouse.move(5, h - 5)
      }
      await page.locator('.desk-spots button').nth(2).focus()
      await page.waitForTimeout(400)
      check(`${tag}: and so does the one with the keyboard focus`, (await border(2)) !== (await border(0)), await border(2))
      // Back, one level at a time: Escape, the button, the browser.
      const back: string[] = []
      for (const how of ['Escape', 'button', 'browser'] as const) {
        await page.locator('.desk-spots button').nth(3).press('Enter')
        await page.waitForTimeout(400)
        back.push(await stopOf(page))
        if (how === 'Escape') await page.keyboard.press('Escape')
        else if (how === 'button') await page.locator('.desk-back').click()
        else await page.goBack()
        await page.waitForTimeout(400)
        back.push(await stopOf(page), await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.spot ?? ''))
      }
      check(`${tag}: Escape, the button and the browser's Back lead from a place to the whole wall, the focus on that place`, back.join() === ['Escape', 'button', 'browser'].map(() => `${PLACE_IDS[3]},skills,3`).join(), back)
      await page.waitForTimeout(1500)
      await press((frames[0].x + frames[0].r) / 2, (frames[0].y + frames[0].b) / 2)
      for (const [i, id] of PLACE_IDS.entries()) {
        if (i) await page.locator('.desk-places button').last().click()
        await page.waitForTimeout(2700)
        const box = await freePart(page)
        const [a, b] = await onScreen(page, i, cornersOf(i))
        const [mx, my] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
        const whole = a[0] >= 0 && b[0] <= box.right && a[1] >= box.top && b[1] <= box.bottom
        // A pipeline may sit a little higher or lower, so that no title above it is cut.
        const centred = Math.abs(mx - box.right / 2) < box.right * 0.03 && Math.abs(my - (box.top + box.bottom) / 2) < (box.bottom - box.top) * (i < 2 ? 0.04 : 0.22)
        const fills = (b[0] - a[0]) / box.right > 0.8 || (b[1] - a[1]) / (box.bottom - box.top) > 0.8
        check(`${tag}: ${id} is whole, centred and large in the free part`, (await stopOf(page)).startsWith(id) && whole && centred && fills, { at: await stopOf(page), a, b, box })
        if (i > 1) {
          // The titles and lights of the lower row and the lights of the upper one, top and bottom.
          const bands = await onScreen(page, i, [2.264, 2.197, 2.184, 2.052, 2.476, 2.344].map((y) => [placeStop(i).look[0], y, META.skills.z] as [number, number, number]))
          const [title, low, high] = [0, 2, 4].map((k) => [bands[k][1], bands[k + 1][1]])
          const cut = [title, low, high].filter(([t, b]) => t < box.top - 1 && b > box.top + 1)
          check(`${tag}: ${id}: the menu cuts no title and no light above it`, cut.length === 0 && (touch || title[1] < 1 || title[0] > box.top - 1), { title, low, high, top: box.top })
        }
        const over = await page.evaluate(([x0, y0, x1, y1]) => {
          const out: string[] = []
          for (let i = 0; i <= 12; i++) for (let j = 0; j <= 6; j++) {
            const e = document.elementFromPoint(x0 + ((x1 - x0) * i) / 12, y0 + ((y1 - y0) * j) / 6)
            if (e && e.tagName !== 'CANVAS') out.push(e.className || e.tagName)
          }
          return out
        }, [Math.max(a[0], 1), a[1], Math.min(b[0], w - 1), b[1]] as const)
        check(`${tag}: ${id}: no label or button over it`, over.length === 0, over)
      }
      // Round again: keys, and the finger on phones.
      await page.keyboard.press('ArrowRight')
      await page.waitForTimeout(300)
      const round = await stopOf(page)
      await page.keyboard.press('ArrowLeft')
      await page.waitForTimeout(300)
      check(`${tag}: the arrow keys go on to the first and back to the last`, round === PLACE_IDS[0] && (await stopOf(page)) === PLACE_IDS[3], [round, await stopOf(page)])
      if (touch) {
        const swipe = async (from: number, to: number) => {
          const cdp = await ctx.newCDPSession(page)
          const y = Math.round(h * 0.3)
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from, y }] })
          for (let k = 1; k <= 6; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from + ((to - from) * k) / 6, y }] })
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
          await page.waitForTimeout(400)
          return stopOf(page)
        }
        const [fwd, back] = [await swipe(w * 0.8, w * 0.3), await swipe(w * 0.2, w * 0.7)]
        check(`${tag}: a swipe goes to the next and the one before`, fwd === PLACE_IDS[0] && back === PLACE_IDS[3], [fwd, back])
      } else if (w >= 900) {
        // From one close-up straight to a neighbour that can be seen (with the text at the bottom none can).
        const box = await freePart(page)
        const went: string[] = []
        for (const [from, to] of [[0, 2], [2, 0], [0, 1]] as const) {
          while ((await stopOf(page)) !== PLACE_IDS[from]) {
            await page.keyboard.press('ArrowRight')
            await page.waitForTimeout(250)
          }
          await page.waitForTimeout(2700)
          const { look } = placeStop(to)
          const pts = await onScreen(page, from, [[look[0] - 0.44, look[1] + (to < 2 ? -0.22 : 0.09), -0.66], [look[0], look[1] + (to < 2 ? -0.22 : 0.1), -0.66]])
          const p = pts.find(([x, y]) => x > 3 && x < box.right - 3 && y > box.top + 3 && y < h - 3)
          if (!p) continue
          await press(...p)
          await page.waitForTimeout(400)
          went.push(`${to}${(await stopOf(page)) === PLACE_IDS[to] ? ' ok' : ` ${await stopOf(page)}`}`)
        }
        check(`${tag}: a click on a neighbour goes straight there`, went.length >= 1 && went.every((x) => x.endsWith('ok')), went)
      }
      await page.goBack()
      await page.waitForTimeout(500)
      const first = await stopOf(page)
      await page.goBack()
      await page.waitForTimeout(500)
      check(`${tag}: Back goes to the whole wall and then to the desk, however many places were seen`, first === 'skills' && (await stopOf(page)) === '' && new URL(page.url()).pathname === `/${lang}`, [first, page.url()])
      check(`${tag}: no console errors`, problems.length === 0, problems)
      await ctx.close()
    }
  }))
  // A link straight to a place: Back leads to the whole wall, by every way; the cross closes the panel at once.
  for (const how of ['browser', 'button'] as const) {
    const { ctx, page, problems } = await open(browser, '/en?view=desk#pipelines/approvals')
    await page.waitForTimeout(600)
    const at = [await stopOf(page), await page.locator('#desk-panel-title').innerText()]
    if (how === 'browser') await page.goBack()
    else await page.locator('.desk-back').click()
    await page.waitForTimeout(600)
    at.push(await stopOf(page), (await page.locator('.desk-spots button').count()).toString())
    await page.locator('.desk-close').click()
    await page.waitForTimeout(500)
    at.push(await stopOf(page))
    check(`a link to a place opens it, and Back (${how}) leads to the whole wall`, at.join() === 'pipelines/approvals,Data pipelines,skills,4,', at)
    await page.locator('.desk-nav button').nth(1).click()
    await page.locator('.desk-spots button').nth(1).click()
    await page.waitForTimeout(300)
    const deep = await stopOf(page)
    await page.locator('.desk-close').click()
    await page.waitForTimeout(500)
    check(`the cross closes a place and the wall at once (${how})`, deep === 'skills/data' && (await stopOf(page)) === '' && problems.length === 0, [deep, await stopOf(page), problems])
    await ctx.close()
  }
  // Nothing turns dark: at the first place the plates below, at a pipeline the skills above, and the menu's strip are as bright as at another stop.
  const { ctx, page, problems } = await open(browser, '/en?view=desk#skills/development', { reducedMotion: 'reduce' })
  await page.waitForTimeout(1500)
  const top = Math.round((await page.locator('.desk-nav').boundingBox())!.y + 44)
  const [p0, p1] = await onScreen(page, 0, [[-0.93, 1.945, -0.7], [0.05, 1.7, -0.7]])
  const lit = await brightness(page, Math.max(0, p0[0]), p0[1], Math.min(p1[0], 1000) - Math.max(0, p0[0]), Math.min(p1[1], 899) - p0[1])
  await page.evaluate(() => void (location.hash = 'pipelines/retail'))
  await page.waitForTimeout(1200)
  const [q0, q1] = await onScreen(page, 2, [[-0.93, 1.945, -0.7], [0.05, 1.7, -0.7]])
  const own = await brightness(page, q0[0], q0[1], q1[0] - q0[0], q1[1] - q0[1])
  check('the pipeline is as bright beside the skills as at its own place', lit > own * 0.75, { lit, own, top })
  check('light runs only where it should: reduced motion stands still', (await page.locator('.desk-canvas').screenshot()).equals(await page.locator('.desk-canvas').screenshot()))
  check('no console errors', problems.length === 0, problems)
  await ctx.close()
}

/** The languages: on the wall and in the panel, in both languages. */
async function languages(browser: Browser) {
  await Promise.all(([[1440, 900, 'en'], [1440, 900, 'vi'], [390, 844, 'en'], [320, 568, 'vi']] as const).map(async ([w, h, lang]) => {
    const touch = w < 900
    const want = lang === 'en' ? ['Vietnamese|5 of 5, Native', 'English|5 of 5, Professional', 'Russian|5 of 5, Professional', 'Korean|1 of 5, Beginner'] : ['Tiếng Việt|5 trên 5, Bản ngữ', 'Tiếng Anh|5 trên 5, Chuyên nghiệp', 'Tiếng Nga|5 trên 5, Chuyên nghiệp', 'Tiếng Hàn|1 trên 5, Sơ cấp']
    const { ctx, page, problems } = await open(browser, `/${lang}?view=desk`, { viewport: { width: w, height: h }, isMobile: touch, hasTouch: touch })
    const tag = `${w}x${h} ${lang}`
    // Every row as it is read out; and as it is seen: the flags, and stars and words each in one column.
    const rows = (sel: string) => page.locator(sel).filter({ has: page.locator('[data-stars]') }).evaluateAll((all) => all.map((e) => [e.querySelector('dt'), e.querySelector('dd')].map((t) => t?.textContent?.trim()).join('|')))
    const inLine = async (sel: string) => {
      const seen = await page.locator(sel).filter({ has: page.locator('[data-stars]') }).evaluateAll((all) =>
        all.map((e) => ({
          cut: e.scrollWidth > e.clientWidth || !e.querySelector('img')?.naturalWidth,
          at: ['img', '[data-stars]', '[data-stars] + span'].map((q) => Math.round(e.querySelector(q)!.getBoundingClientRect().left - e.getBoundingClientRect().left)).join(),
        })),
      )
      return seen.length === 4 && seen.every((r) => !r.cut && r.at === seen[0].at)
    }
    const { x, y, z } = LANGUAGES
    if (!touch) {
      await page.waitForTimeout(2000)
      const [a, b] = await onScreen(page, homeStop(w / h), [[x - LANGUAGES.w / 2, y + LANGUAGES.h / 2, z], [x + LANGUAGES.w / 2, y - LANGUAGES.h / 2, z]], true)
      const covered = await page.evaluate(([x0, y0, x1, y1]) => [...document.querySelectorAll<HTMLElement>('.desk-pin')].filter((e) => { const r = e.getBoundingClientRect(); return getComputedStyle(e).visibility !== 'hidden' && r.left < x1 && x0 < r.right && r.top < y1 && y0 < r.bottom }).map((e) => e.dataset.pin), [a[0], a[1], b[0], b[1]] as const)
      check(`${tag}: no label covers the plate`, covered.length === 0, covered)
      await page.mouse.click((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    } else await page.evaluate(() => void (location.hash = 'languages'))
    await page.waitForTimeout(2700)
    const text = await rows('.desk-langs > div')
    check(`${tag}: a click comes close, the panel names every language and level`, (await stopOf(page)) === 'languages' && text.join() === want.join(), text)
    check(`${tag}: in the panel flags, stars and words stand in columns`, await inLine('.desk-langs > div'))
    const box = await freePart(page)
    const [a, b] = await onScreen(page, VIEWS.languages, [[x - LANGUAGES.w / 2, y + LANGUAGES.h / 2, z], [x + LANGUAGES.w / 2, y - LANGUAGES.h / 2, z]])
    check(`${tag}: the plate is whole and large in the free part`, a[0] >= 0 && b[0] <= box.right && a[1] >= box.top && b[1] <= box.bottom && (b[0] - a[0] > box.right * 0.75 || b[1] - a[1] > (box.bottom - box.top) * 0.75), { a, b, box })
    await page.goBack()
    await page.waitForTimeout(400)
    check(`${tag}: Back returns to the desk`, (await stopOf(page)) === '')
    check(`${tag}: no console errors`, problems.length === 0, problems)
    await ctx.close()
  }))
}


/** The flank of the cat, in the room. */
const CAT_MIDDLE = [META.cat.at[0], META.cat.at[1] + 0.07 * META.cat.scale, META.cat.at[2]] as const

/** Petting the cat: mouse, button, finger; purring only then, and muted for good when asked. */
async function cat(browser: Browser) {
  const says = (p: Page) => p.locator('.desk-panel-body [role=status]').innerText()
  // Counts the sound sources the page starts, and how loud they are asked to be.
  const listen = (p: Page) => p.addInitScript(() => {
    const w = window as unknown as { purr: number[] }
    w.purr = []
    const set = AudioParam.prototype.setTargetAtTime
    AudioParam.prototype.setTargetAtTime = function (v, t, c) {
      w.purr.push(v)
      return set.call(this, v, t, c)
    }
  })
  const purr = (p: Page) => p.evaluate(() => (window as unknown as { purr: number[] }).purr)
  const mood = (p: Page, re: RegExp, ms = 6000) => p.waitForFunction((src) => new RegExp(src, 'i').test(document.querySelector('.desk-panel-body [role=status]')?.textContent ?? ''), re.source, { timeout: ms }).then(() => true, () => false)
  const { ctx, page, problems } = await open(browser, '/en?view=desk')
  await listen(page)
  let hands = 0
  page.on('request', (r) => r.url().endsWith('/hand.bin') && hands++)
  await page.reload({ waitUntil: 'load' })
  await page.waitForSelector('.desk-ready', { timeout: 40_000 })
  await page.waitForTimeout(1500)
  const early = hands
  await page.evaluate(() => void (location.hash = 'cat'))
  await page.waitForTimeout(2600)
  check('the hand is not part of the first load, and comes with the cat view, before any stroke', early === 0 && hands === 1, [early, hands])
  const [spot] = await onScreen(page, VIEWS.cat, [CAT_MIDDLE])
  check('the cat sleeps on the desk, silently', /fast asleep/i.test(await says(page)) && (await purr(page)).length === 0, await says(page))
  await page.mouse.move(...spot)
  await page.waitForTimeout(100)
  check('over the cat the cursor is a hand', await page.locator('.desk-canvas canvas').evaluate((e) => e.classList.contains('desk-hand') && getComputedStyle(e).cursor !== 'auto'))
  const strokeMouse = async (n = 12) => {
    for (let i = 0; i < n; i++) await page.mouse.move(spot[0] + (i % 2 ? 60 : -60), spot[1] + (i % 3) * 6, { steps: 6 })
  }
  await strokeMouse()
  check('stroking it with the mouse makes it happy, and it purrs', /purr|enjoy|happy|likes/i.test(await says(page)) && (await purr(page)).some((v) => v > 0), [await says(page), await purr(page)])
  await page.mouse.down()
  await strokeMouse(6)
  await page.mouse.up()
  const [again] = await onScreen(page, VIEWS.cat, [CAT_MIDDLE])
  check('stroking with the button down keeps the stop', (await stopOf(page)) === 'cat' && again[0] === spot[0])
  await page.mouse.move(700, 850)
  check('then it falls asleep again', await mood(page, /fast asleep/, 20_000))
  check('the purr has faded', (await purr(page)).at(-1) === 0, await purr(page))
  await page.locator('.desk-panel button', { hasText: 'Pet the cat' }).focus()
  await page.keyboard.press('Enter')
  check('the Pet button does it too', await mood(page, /purr|enjoy|happy|likes/))
  await page.locator('.desk-mute').click()
  const mute = await page.locator('.desk-mute').innerText()
  await page.locator('.desk-lang').click()
  await page.waitForURL(/\/vi/)
  await page.waitForSelector('.desk-ready', { timeout: 40_000 })
  await page.waitForTimeout(400)
  const kept = await page.locator('.desk-mute').getAttribute('aria-pressed')
  await page.locator('.desk-panel .desk-primary').click()
  await page.waitForTimeout(700)
  check('muting stops the purr and is remembered', /off/i.test(mute) && kept === 'false' && !(await purr(page)).some((v) => v > 0), { mute, kept })
  check('no console errors', problems.length === 0, problems)
  await ctx.close()

  const m = await open(browser, '/en?view=desk#cat', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  await m.page.waitForTimeout(1500)
  const [t] = await onScreen(m.page, VIEWS.cat, [CAT_MIDDLE])
  const cdp = await m.ctx.newCDPSession(m.page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  await touch('touchStart', t[0] - 40, t[1])
  for (let i = 0; i < 40; i++) {
    await touch('touchMove', t[0] + Math.sin(i / 3) * 40, t[1] + (i % 4))
    await m.page.waitForTimeout(16)
  }
  // The hand has to arrive first.
  const happy = await mood(m.page, /purr|enjoy|happy|likes/)
  await touch('touchEnd')
  check('a finger strokes the cat', happy && (await stopOf(m.page)) === 'cat' && m.problems.length === 0, [await says(m.page), m.problems])
  await m.ctx.close()

  // A slow hand: nothing says "happy" and nothing purrs before it is there. One that never comes: the cat sleeps on.
  const late = await open(browser, '/en?view=desk')
  await listen(late.page)
  let arrive: () => void = () => {}
  const gate = new Promise<void>((ok) => (arrive = ok))
  await late.ctx.route('**/hand.bin', async (r) => {
    await gate
    await r.continue()
  })
  await late.page.goto(`${BASE}/en?view=desk&slow#cat`, { waitUntil: 'load' })
  await late.page.waitForSelector('.desk-ready', { timeout: 40_000 })
  await late.page.locator('.desk-panel .desk-primary').click()
  const soon = await mood(late.page, /purr|enjoy|happy|likes/, 2500)
  const quiet = !(await purr(late.page)).some((v) => v > 0)
  arrive()
  check('petted before the hand has loaded: it sleeps on until the hand is there, then it is happy', !soon && quiet && (await mood(late.page, /purr|enjoy|happy|likes/)), { soon, quiet })
  await late.ctx.unroute('**/hand.bin')
  await late.ctx.route('**/hand.bin', (r) => r.abort())
  await late.page.reload({ waitUntil: 'load' })
  await late.page.waitForSelector('.desk-ready', { timeout: 40_000 })
  const before = late.problems.length
  await late.page.locator('.desk-panel .desk-primary').click()
  const never = await mood(late.page, /purr|enjoy|happy|likes/, 2500)
  await late.ctx.unroute('**/hand.bin')
  await late.page.locator('.desk-panel .desk-primary').click()
  check('a hand that does not load: the cat sleeps on, and the next click tries again', !never && (await mood(late.page, /purr|enjoy|happy|likes/)), { never, more: late.problems.slice(before) })
  await late.ctx.close()

  const calm = await open(browser, '/en?view=desk#cat', { reducedMotion: 'reduce' })
  await calm.page.waitForTimeout(800)
  await calm.page.locator('.desk-panel .desk-primary').click()
  check('reduced motion: it still reacts', await mood(calm.page, /purr|enjoy|happy|likes/))
  check('reduced motion: and falls asleep again', await mood(calm.page, /fast asleep/, 20_000))
  await calm.ctx.close()
}

/** The view outside the window: choosing by mouse, keyboard and touch, remembering, blocked storage, bad values, failed downloads. */
async function windowViews(browser: Browser) {
  const title = (p: Page) => p.locator('#desk-panel-title').innerText()
  const checked = (p: Page) => p.locator('.desk-view input:checked').getAttribute('value')
  const saved = (p: Page) => p.evaluate((k) => localStorage.getItem(k), WINDOW_KEY)
  const settle = (p: Page, name: string) => p.waitForFunction((n) => document.querySelector('#desk-panel-title')?.textContent === n, name, { timeout: 15_000 }).then(() => true, () => false)
  const { ctx, page, problems } = await open(browser, '/en?view=desk')
  const got: string[] = []
  page.on('request', (r) => r.url().includes('/desk/views/') && got.push(r.url().split('/').pop() as string))
  await page.waitForTimeout(1500)
  await page.reload({ waitUntil: 'load' })
  await page.waitForSelector('.desk-ready', { timeout: 40_000 })
  await page.waitForTimeout(1500)
  check('at first only the chosen view is downloaded', got.length === 1 && got[0].startsWith('hanoi'), got)
  await page.locator('[data-pin=window]').click()
  await page.waitForTimeout(1500)
  check('the picker opens with Hanoi chosen, and asks only for thumbnails', (await checked(page)) === 'hanoi' && got.slice(1).every((g) => /-thumb/.test(g)) && got.length === 1 + VIEW_IDS.length, got)
  const pic = async () => (await page.locator('.desk-canvas').screenshot()).toString('base64')
  let same = 0
  let last = await pic()
  for (const id of [...VIEW_IDS.slice(1), 'hanoi'] as const) {
    await page.locator(`.desk-view input[value=${id}]`).check()
    const ok = await settle(page, viewText('en', id).name)
    const text = await page.locator('.desk-panel-body p').first().innerText()
    await page.waitForTimeout(1000)
    const now = await pic()
    if (now === last) same++
    last = now
    check(`view ${id}: hangs outside, named and described, remembered`, ok && text === viewText('en', id).text && (await saved(page)) === id && /Hoan Kiem/.test(text) === (id === 'hanoi'), [await title(page), text, await saved(page)])
  }
  check('each choice changes the picture', same === 0, same)
  await page.locator('.desk-view input:checked').focus()
  await page.keyboard.press('ArrowRight')
  check('arrow keys choose the next view', (await checked(page)) === VIEW_IDS[1] && (await settle(page, viewText('en', VIEW_IDS[1]).name)), await checked(page))
  // Quickly one after the other: the last one wins.
  for (const id of ['fuji', 'beach', 'neon'] as const) await page.locator(`.desk-view input[value=${id}]`).check()
  await settle(page, viewText('en', 'neon').name)
  await page.waitForTimeout(1000) // and nothing comes after it
  check('of several quick choices the last one stays', (await title(page)) === viewText('en', 'neon').name && (await saved(page)) === 'neon', [await title(page), await saved(page)])
  await page.reload({ waitUntil: 'load' })
  await page.waitForSelector('.desk-ready', { timeout: 40_000 })
  await page.waitForTimeout(500)
  check('after a reload the chosen view is back', (await title(page)) === viewText('en', 'neon').name && (await checked(page)) === 'neon')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
  check('the label on the desk has its name', (await page.locator('[data-pin=window]').innerText()).trim() === viewText('en', 'neon').name)
  await page.evaluate(() => void (location.hash = 'window'))
  await ctx.route(`**${viewTexture('sapa', 'high')}`, (r) => r.abort())
  const before = problems.length
  await page.locator('.desk-view input[value=sapa]').click() // not check(): it goes back as soon as the download fails
  await page.waitForSelector('.desk-view-note[data-failed]', { timeout: 10_000 }).catch(() => {})
  check('a view that does not load: a message, and the old one stays', /did not load/.test(await page.locator('.desk-view-note').innerText()) && (await title(page)) === viewText('en', 'neon').name && (await checked(page)) === 'neon' && (await saved(page)) === 'neon', [await title(page), await checked(page)])
  problems.length = before // the browser logs the failed download
  check('no console errors', problems.length === 0, problems)
  await ctx.close()

  const bad = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const p2 = await bad.newPage()
  const shouts: string[] = []
  p2.on('console', (m) => m.type() === 'error' && shouts.push(m.text()))
  p2.on('pageerror', (e) => shouts.push(e.message))
  await p2.goto(`${BASE}/vi?view=desk#window`, { waitUntil: 'load' })
  for (const old of ['atlantis', 'space', 'dalat']) {
    await p2.evaluate(([k, v]) => localStorage.setItem(k, v), [WINDOW_KEY, old] as const)
    await p2.reload({ waitUntil: 'load' })
    await p2.waitForSelector('.desk-ready', { timeout: 40_000 })
    await p2.waitForTimeout(400)
    check(`saved "${old}", which does not exist (any more), falls back to Hanoi`, (await title(p2)) === viewText('vi', 'hanoi').name && shouts.length === 0, shouts)
  }
  await bad.close()

  const blocked = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  await blocked.addInitScript(() => Object.defineProperty(window, 'localStorage', { get: () => { throw new DOMException('blocked', 'SecurityError') } }))
  const p3 = await blocked.newPage()
  await p3.goto(`${BASE}/en?view=desk#window`, { waitUntil: 'load' })
  await p3.waitForSelector('.desk-ready', { timeout: 40_000 })
  await p3.locator('.desk-view', { hasText: viewText('en', 'halong').name }).tap()
  const tapped = await settle(p3, viewText('en', 'halong').name)
  await p3.locator('.desk-back').tap()
  await p3.waitForTimeout(500)
  check('storage blocked, on a phone: a tap chooses, and it lasts for the visit', tapped && (await p3.locator('[data-pin=window]').textContent())?.trim() === viewText('en', 'halong').name)
  await blocked.close()

  const calm = await open(browser, '/en?view=desk#window', { reducedMotion: 'reduce' })
  await calm.page.locator('.desk-view input[value=aurora]').check()
  await settle(calm.page, viewText('en', 'aurora').name)
  await calm.page.waitForTimeout(150)
  const s1 = (await calm.page.locator('.desk-canvas').screenshot()).toString('base64')
  await calm.page.waitForTimeout(900)
  check('reduced motion: the view changes at once, without a fade', s1 === (await calm.page.locator('.desk-canvas').screenshot()).toString('base64'))
  await calm.ctx.close()
}

/** A browser that blocks all cookies also blocks localStorage and sessionStorage: every kind of page must still work. */
async function storage() {
  const dir = mkdtempSync(join(tmpdir(), 'desk-check-'))
  mkdirSync(join(dir, 'Default'))
  writeFileSync(join(dir, 'Default', 'Preferences'), JSON.stringify({ profile: { default_content_setting_values: { cookies: 2 } } }))
  const ctx = await chromium.launchPersistentContext(dir, { executablePath: CHROME, headless: true, args: GPU, viewport: { width: 1440, height: 900 } })
  try {
    await ctx.route('**/*', (r) => (['GET', 'HEAD'].includes(r.request().method()) ? r.continue() : r.abort()))
    const page = await ctx.newPage()
    const problems: string[] = []
    page.on('pageerror', (e) => problems.push(e.message))
    await page.goto(`${BASE}/en?view=desk`, { waitUntil: 'load' })
    const blocked = await page.evaluate(() => ['localStorage', 'sessionStorage'].map((k) => {
      try {
        void (window as unknown as Record<string, Storage>)[k].length
        return false
      } catch {
        return true
      }
    }))
    check('this browser really blocks both storages', blocked.every(Boolean), blocked)
    check('storage blocked: the desk opens', await page.waitForSelector('.desk-ready', { timeout: 40_000 }).then(() => true, () => false))
    await page.evaluate(() => void (location.hash = 'window'))
    await page.locator('.desk-view input[value=halong]').check()
    await page.waitForFunction((name) => document.querySelector('#desk-panel-title')?.textContent === name, viewText('en', 'halong').name, { timeout: 15_000 }).catch(() => {})
    const note = await page.locator('.desk-view-note').innerText()
    check('storage blocked: a view can be chosen, and the note does not promise to keep it', (await page.locator('#desk-panel-title').innerText()) === viewText('en', 'halong').name && /this visit/.test(note), note)
    await page.keyboard.press('Escape')
    await page.locator('.desk-simple').click()
    check('storage blocked: 2D view and back', await page.locator('#projects').isVisible())
    await page.locator('.view-switch:visible').click()
    await page.waitForSelector('.desk-ready', { timeout: 40_000 })
    for (const [path, seen] of [['/en', '#projects'], ['/en/cv', '.cv'], ['/vi/readme', '#editor'], ['/en/certifications/1', '#editor']] as const) {
      await page.goto(BASE + path, { waitUntil: 'load' })
      await page.waitForTimeout(600)
      const text = await page.locator('body').innerText()
      check(`storage blocked: ${path} shows its page`, (await page.locator(seen).first().isVisible()) && !/couldn.t load|application error/i.test(text), text.slice(0, 80))
    }
    // Tabs live in memory: one more opens from the explorer, and the first one stays.
    await page.goto(`${BASE}/en/cv`, { waitUntil: 'load' })
    const tabs = page.locator('nav[aria-label="Open editors"] a, nav[aria-label="Open Editors"] a')
    const before = await tabs.count()
    await page.locator('#explorer a[href="/en/readme"]').first().click()
    await page.waitForURL(/readme/, { timeout: 10_000 })
    check('storage blocked: tabs work within the visit', before === 1 && (await tabs.count()) === 2, [before, await tabs.count()])
    check('storage blocked: no page errors', problems.length === 0, problems)
  } finally {
    await ctx.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
  }
}

/** prefers-reduced-motion: a still picture and cuts instead of flights. */
async function motion(browser: Browser) {
  // The figure of digits on the page underneath: still while the desk covers it, moving in the 2D view.
  const under = await open(browser, '/en?view=desk')
  await under.page.evaluate(() => {
    const w = window as unknown as { reads: number }
    w.reads = 0
    const read = CanvasRenderingContext2D.prototype.getImageData
    CanvasRenderingContext2D.prototype.getImageData = function (this: CanvasRenderingContext2D, ...a: Parameters<typeof read>) {
      w.reads++
      return read.apply(this, a)
    } as typeof read
  })
  const reads = async () => {
    const n = () => under.page.evaluate(() => (window as unknown as { reads: number }).reads)
    const from = await n()
    await under.page.waitForTimeout(1500)
    return (await n()) - from
  }
  const covered = await reads()
  await under.page.locator('.desk-nav button', { hasText: '2D' }).click()
  await under.page.waitForTimeout(600)
  const seen = await reads()
  check('the figure on the 2D page is not drawn behind the desk, and moves in the 2D view', covered === 0 && seen > 5, { covered, seen })
  await under.ctx.close()
  const rm = await open(browser, '/en?view=desk', { reducedMotion: 'reduce' })
  await rm.page.waitForTimeout(1200)
  const still = async () => (await rm.page.locator('.desk-canvas').screenshot()).toString('base64')
  const a = await still()
  await rm.page.waitForTimeout(1500)
  check('reduced motion: the picture stands still', a === (await still()))
  await rm.page.locator('.desk-nav button').first().click()
  await rm.page.waitForTimeout(500)
  const b = await still()
  await rm.page.waitForTimeout(700)
  check('reduced motion: stops are cuts, not flights', b !== a && b === (await still()))
  check('reduced motion: no console errors', rm.problems.length === 0, rm.problems)
  // The visitor changes the system setting while the page is open: both ways, without a reload.
  await rm.page.keyboard.press('Escape')
  await rm.page.emulateMedia({ reducedMotion: 'no-preference' })
  await rm.page.waitForTimeout(1200)
  const m1 = await still()
  await rm.page.waitForTimeout(700)
  check('motion switched on while open: the scene moves', m1 !== (await still()))
  await rm.page.emulateMedia({ reducedMotion: 'reduce' })
  await rm.page.waitForTimeout(1500)
  const m2 = await still()
  await rm.page.waitForTimeout(1200)
  check('motion switched off while open: the scene stands still', m2 === (await still()))
  await rm.ctx.close()
}

/** No WebGL, no JavaScript, and a scene file that fails to load. */
async function fallback(browser: Browser) {
  const noGl = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--disable-3d-apis'] })
  const g = await open(noGl, '/en?view=desk', {}, false)
  await g.page.waitForTimeout(1200)
  check('without WebGL: 2D view, no desk, no 3D button', !(await g.page.locator('[data-desk-overlay]').isVisible()) && (await g.page.locator('#projects').isVisible()) && (await g.page.locator('.view-switch:visible').count()) === 0)
  check('without WebGL: page is not inert', (await g.page.evaluate(() => document.querySelectorAll('[inert]').length)) === 0 || (await g.page.evaluate(() => !document.querySelector('#projects')?.closest('[inert]'))))
  check('without WebGL: no console errors', g.problems.length === 0, g.problems)
  await noGl.close()

  const js = await open(browser, '/en?view=desk', { javaScriptEnabled: false }, false)
  check('without JavaScript: full page content', (await js.page.locator('#projects').isVisible()) && !(await js.page.locator('[data-desk-overlay]').isVisible()))
  await js.ctx.close()

  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  await page.route('**/desk/scene/desk.glb', (r) => r.abort())
  await page.goto(`${BASE}/en?view=desk`, { waitUntil: 'load' })
  const msg = await page.waitForSelector('.desk-failed', { timeout: 15_000 }).then(() => true, () => false)
  check('scene file missing: message and 2D view, which the address says too', msg && (await page.locator('#projects').isVisible()) && !page.url().includes('view='))
  check('it blames the download, not the device', /did not finish loading/.test(await page.locator('.desk-failed').innerText()))
  await page.unroute('**/desk/scene/desk.glb')
  await page.locator('.desk-failed button').click()
  check('"Try again" brings the desk', await page.waitForSelector('.desk-ready', { timeout: 40_000 }).then(() => true, () => false))
  await ctx.close()

  const slow = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const p2 = await slow.newPage()
  await p2.route('**/desk/scene/desk.glb', () => {}) // never answered
  await p2.goto(`${BASE}/en?view=desk`)
  check('scene file that never arrives: message after about 20 s', await p2.waitForSelector('.desk-failed', { timeout: 35_000 }).then(() => true, () => false))
  await slow.close()
}

/** Every link in the desk overlay, and the site's deep pages in both languages. */
async function links(browser: Browser) {
  const seen = new Set<string>()
  for (const lang of ['en', 'vi'] as const) {
    const { ctx, page } = await open(browser, `/${lang}?view=desk`)
    for (const stop of STOPS) {
      await page.evaluate((s) => void (location.hash = s), stop)
      await page.waitForTimeout(250)
      for (const h of await page.locator('[data-desk-overlay] a').evaluateAll((els) => els.map((e) => (e as HTMLAnchorElement).href))) seen.add(h.split('#')[0])
    }
    await ctx.close()
    for (const p of ['readme', 'cv', 'certifications/1']) seen.add(`${BASE}/${lang}/${p}`)
  }
  const web = [...seen].filter((h) => /^https?:/.test(h))
  const results = await Promise.all(
    web.map(async (h) => {
      const res = await fetch(h, { signal: AbortSignal.timeout(20_000), headers: { 'user-agent': 'Mozilla/5.0' } }).catch(() => null)
      // A Cloudflare "are you human" page: the site is up, but it does not let scripts see the page itself.
      return [h, res?.headers.get('cf-mitigated') === 'challenge' ? 999 : (res?.status ?? 0)] as const
    }),
  )
  const local = results.filter(([h]) => h.startsWith(BASE))
  const bad = local.filter(([, s]) => s !== 200)
  check(`${local.length} links inside the site answer 200`, bad.length === 0, bad)
  // LinkedIn answers bots with 999 (and so does this check for a Cloudflare challenge): reachable, just not for scripts.
  const out = results.filter(([h]) => !h.startsWith(BASE))
  const dead = out.filter(([, s]) => s !== 200 && s !== 999)
  const guarded = out.filter(([, s]) => s === 999).length
  check(`${out.length} outside links are reachable (${guarded} of them only answer people, not scripts)`, dead.length === 0, dead)
}

/** From the 2D page to the desk and back: the button, Back and Forward, a reload, the other language, the place in the text. */
async function views(browser: Browser) {
  const up = (p: Page) => p.waitForSelector('.desk-ready', { timeout: 40_000 }).then(() => true, () => false)
  const is2d = (p: Page) => p.waitForFunction(() => !document.querySelector('[data-desk-overlay]') && !document.documentElement.dataset.desk && !document.querySelector('#projects')?.closest('[inert]'), null, { timeout: 10_000 }).then(() => true, () => false)
  const at = (p: Page) => p.evaluate(() => location.pathname + location.search + location.hash)
  for (const [w, h] of [[1440, 900], [390, 844], [320, 568]] as const) {
    const touch = w < 900
    const { ctx, page, problems } = await open(browser, '/en', { viewport: { width: w, height: h }, isMobile: touch, hasTouch: touch }, false)
    const tag = `${w}x${h}`
    const button = page.locator('.view-switch:visible')
    await button.waitFor({ timeout: 10_000 })
    const box = (await button.boundingBox()) as { x: number; y: number; width: number; height: number }
    check(`${tag}: a plain address opens in 2D, with a "3D" button on screen`, (await is2d(page)) && (await button.innerText()) === '3D' && box.x >= 0 && box.x + box.width <= w && (!touch || (box.width >= 44 && box.height >= 36)), box)
    const scrolled = () => page.locator('#editor').evaluate((e) => Math.round(e.scrollTop))
    await page.locator('#editor').evaluate((e) => e.scrollTo({ top: 900, behavior: 'instant' }))
    await page.waitForTimeout(500)
    const place = await scrolled()
    const depth = await page.evaluate(() => history.length)
    await button.click()
    check(`${tag}: "3D" opens the desk, and the address says so`, (await up(page)) && (await at(page)) === '/en?view=desk', await at(page))
    await page.locator('.desk-nav button', { hasText: 'Skills' }).click()
    await page.waitForTimeout(400)
    await page.goBack()
    await page.waitForTimeout(400)
    check(`${tag}: Back closes the stop, the desk stays`, (await at(page)) === '/en?view=desk' && (await page.locator('[data-desk-overlay]').isVisible()), await at(page))
    await page.goBack()
    check(`${tag}: Back again leads to the 2D page, where the reader was`, (await is2d(page)) && (await at(page)) === '/en' && Math.abs((await scrolled()) - place) < 3, [await at(page), place, await scrolled()])
    await page.goForward()
    check(`${tag}: Forward opens the desk again`, (await up(page)) && (await at(page)) === '/en?view=desk', await at(page))
    await page.locator('.desk-nav button', { hasText: 'Skills' }).click()
    await page.waitForTimeout(400)
    await page.locator('.desk-simple').click()
    check(`${tag}: "2D" from an open stop leads back to the same page`, (await is2d(page)) && (await at(page)) === '/en' && Math.abs((await scrolled()) - place) < 3 && (await page.evaluate(() => history.length)) <= depth + 2, [await at(page), await scrolled()])
    // A reload and the other language keep the view; "2D" works there too, where no 2D page lies below in the history.
    await button.click()
    await up(page)
    await page.locator('.desk-nav button', { hasText: 'Skills' }).click()
    await page.waitForTimeout(300)
    await page.reload({ waitUntil: 'load' })
    check(`${tag}: a reload stays on the desk, at the stop`, (await up(page)) && (await at(page)) === '/en?view=desk#skills', await at(page))
    await page.locator('.desk-lang').click()
    await page.waitForURL(/\/vi/, { timeout: 10_000 })
    check(`${tag}: the other language opens the desk at the stop`, (await up(page)) && (await at(page)) === '/vi?view=desk#skills', await at(page))
    await page.locator('.desk-simple').click()
    check(`${tag}: and "2D" its 2D page`, (await is2d(page)) && (await at(page)) === '/vi', await at(page))
    await page.goto(`${BASE}/en`, { waitUntil: 'load' })
    check(`${tag}: after all that a plain address is 2D`, (await is2d(page)) && (await at(page)) === '/en')
    if (!touch) {
      await page.locator('a[hreflang=vi]:visible').first().click()
      await page.waitForURL(/\/vi$/, { timeout: 10_000 })
      check(`${tag}: the 2D page changes its language as before, and has the button`, (await is2d(page)) && (await button.waitFor({ timeout: 10_000 }).then(() => true, () => false)) && (await button.getAttribute('aria-label')) === 'Xem bản 3D')
      await page.locator('#explorer a[href="/vi/readme"]').first().click()
      await page.waitForURL(/readme/, { timeout: 10_000 })
      await page.waitForTimeout(500)
      check(`${tag}: other pages have no 3D button`, (await button.count()) === 0)
      await page.goBack()
      check(`${tag}: and back home it is there again`, await button.waitFor({ timeout: 10_000 }).then(() => true, () => false))
    }
    check(`${tag}: no console errors`, problems.length === 0, problems)
    await ctx.close()
  }
}

/** The window changes its size: while the desk loads, while it is up and at a stop; the picture always fills it, the menu stays on screen. */
async function resize(browser: Browser) {
  const sizes = [[1000, 700], [420, 800], [1440, 900], [320, 568], [900, 500], [1280, 720]] as const
  const { ctx, page, problems } = await open(browser, '/en', {}, false)
  await page.locator('.view-switch:visible').click()
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(120)
  }
  check('resized while it loads: the desk comes up', await page.waitForSelector('.desk-ready', { timeout: 40_000 }).then(() => true, () => false))
  const fits = async (w: number, h: number) => {
    await page.waitForTimeout(700)
    return page.evaluate(([w, h]) => {
      const c = document.querySelector('.desk-canvas canvas')!.getBoundingClientRect()
      const nav = [...document.querySelectorAll('.desk-nav button, .desk-nav a')].map((e) => e.getBoundingClientRect())
      const gl = document.querySelector('.desk-canvas canvas') as HTMLCanvasElement
      return { canvas: [Math.round(c.width), Math.round(c.height)].join() === [w, h].join(), shape: Math.abs(gl.width / gl.height - w / h) < 0.02, nav: nav.every((r) => r.left >= 0 && r.right <= w + 1 && r.bottom <= h) }
    }, [w, h] as const)
  }
  for (const stop of ['', 'skills', 'about', 'contact']) {
    await page.evaluate((s) => void (location.hash = s), stop)
    await page.waitForTimeout(500)
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      const f = await fits(width, height)
      const p = stop ? await page.locator('.desk-panel').boundingBox() : null
      check(`${stop || 'overview'} at ${width}x${height}: the picture fills the window, menu and panel are on screen`, f.canvas && f.shape && f.nav && (!stop || (!!p && p.x >= 0 && p.x + p.width <= width + 1 && p.y + p.height <= height + 1)), { ...f, p })
    }
  }
  await page.evaluate(() => void (location.hash = ''))
  await page.locator('.desk-simple').click()
  await page.waitForTimeout(500)
  check('and the 2D page comes back at that size', await page.locator('.view-switch:visible').isVisible())
  check('no console errors', problems.length === 0, problems)
  await ctx.close()
}

/** The 2D page: it loads nothing of the desk by itself, search engines see it as before, and its contact form works (answered by a stand-in). */
async function homePage(browser: Browser) {
  for (const lang of ['en', 'vi'] as const) {
    const res = await fetch(`${BASE}/${lang}`)
    const html = await res.text()
    check(`${lang}: the main address is the page without ?view=desk, and it may be found`, new RegExp(`<link rel="canonical" href="[^"]+/${lang}"`).test(html) && /hrefLang="vi"/i.test(html) && !/noindex/.test(html + (res.headers.get('x-robots-tag') ?? '')))
    const desk = await fetch(`${BASE}/${lang}?view=desk`)
    check(`${lang}: with ?view=desk the same page is served`, desk.status === 200 && new RegExp(`<link rel="canonical" href="[^"]+/${lang}"`).test(await desk.text()))
    const json = await fetch(`${BASE}/${lang}/desk.json`)
    const data = (await json.json()) as { lang?: string; projects?: unknown[] }
    check(`${lang}: the desk's data is there, in its language, and not for search engines`, json.status === 200 && data.lang === lang && (data.projects?.length ?? 0) > 5 && /noindex/.test(json.headers.get('x-robots-tag') ?? ''))
  }
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  const urls: string[] = []
  const big: string[] = []
  page.on('response', async (r) => {
    urls.push(new URL(r.url()).pathname)
    if (/\.js$/.test(new URL(r.url()).pathname) && /WebGLRenderer|\.desk-canvas/.test(await r.text().catch(() => ''))) big.push(r.url())
  })
  const ofDesk = () => urls.filter((u) => /^\/desk\/|\/desk\.json$/.test(u))
  await page.goto(`${BASE}/en`, { waitUntil: 'load' })
  await page.locator('.view-switch:visible').waitFor({ timeout: 10_000 })
  await page.waitForTimeout(6000) // the pages fetched ahead, too
  check('the 2D page loads no three.js, no picture, no model and no data of the desk', urls.length > 10 && ofDesk().length === 0 && big.length === 0, [ofDesk(), big])
  await page.locator('.view-switch:visible').hover()
  await page.waitForTimeout(1500)
  check('the pointer on the button fetches its scripts and data ahead', big.length > 0 && ofDesk().join() === '/en/desk.json', [ofDesk(), big.length])
  await ctx.route('**/*', (r) => (['GET', 'HEAD'].includes(r.request().method()) ? r.fallback() : r.abort()))
  await ctx.route('**/api/contact', (r) => r.fulfill({ json: { ok: true, test: true } }))
  const f = page.locator('#contact form')
  await f.locator('#contact-name').fill('Test')
  await f.locator('#contact-email').fill('test@example.com')
  await f.locator('#contact-message').fill('Checks the test mode message.')
  await f.locator('button[type=submit]').click()
  // The bot check comes first, so the answer takes a moment.
  await page.waitForFunction(() => document.querySelector('#contact form [role=status]')?.textContent?.trim(), null, { timeout: 15_000 }).catch(() => {})
  const said = await f.locator('[role=status]').innerText()
  check('contact in test mode says that nothing was sent', /test/i.test(said) && /not|nothing/i.test(said), said)
  await ctx.close()
}

/** Tall screens: slides the view along the desk with the finger until `x` (metres) is in the middle. Returns the view it leaves. */
async function slideTo(page: Page, x: number): Promise<Stop> {
  const { width: w, height: h } = page.viewportSize() as { width: number; height: number }
  const home = homeStop(w / h)
  // DeskScene.tsx: a pixel turns the view by 0.0017, CameraRig.tsx makes metres of it.
  const dx = (home.look[0] - x) / (0.0017 * fitDistance(home, fovFor(w / h), w / h))
  const cdp = await page.context().newCDPSession(page)
  const [from, y] = [w * 0.92, h * 0.9]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from, y }] })
  for (let k = 1; k <= 6; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from + (dx * k) / 6, y }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  return { ...home, look: [x, home.look[1], home.look[2]] }
}

/** The owner's figure between the right monitor and the cup: there from the desk, gone where the visitor looks at something else, never in the way of a click. */
async function doll(browser: Browser) {
  // Its picture in one colour that is nowhere else on the desk, so its pixels can be counted.
  const pink = await sharp({ create: { width: 373, height: 1000, channels: 3, background: '#ff00ff' } }).webp({ lossless: true }).toBuffer()
  const pinks = async (page: Page) => {
    // Only the scene: the panel at the window has a picture with neon lights.
    const { data, info } = await sharp(await page.screenshot({ style: '.desk > :not(.desk-canvas) { visibility: hidden !important; }' })).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    const at = (x: number, y: number) => {
      const i = (Math.round(y) * info.width + Math.round(x)) * 3
      return data[i] > 150 && data[i + 2] > 150 && data[i + 1] < 90
    }
    let n = 0
    for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) n += +at(x, y)
    return { n, at }
  }
  await Promise.all(([[1440, 900], [390, 844]] as const).map(async ([width, height]) => {
    const phone = width < 900
    const tag = `${width}x${height}`
    const ctx = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone })
    await ctx.route('**/*', (r) => (['GET', 'HEAD'].includes(r.request().method()) ? r.continue() : r.abort()))
    await ctx.route('**/desk/scene/doll*.webp', (r) => r.fulfill({ body: pink, contentType: 'image/webp' }))
    const page = await ctx.newPage()
    await page.goto(`${BASE}/en?view=desk`, { waitUntil: 'load' })
    await page.waitForSelector('.desk-ready', { timeout: 40_000 })
    await page.waitForTimeout(800)
    const view = phone ? await slideTo(page, DOLL.x) : homeStop(width / height)
    await page.waitForTimeout(400)
    const home = await pinks(page)
    const [head, feet, l, r] = await onScreen(page, view, [[DOLL.x, DOLL.y + DOLL.h, DOLL.z], [DOLL.x, DOLL.y, DOLL.z], ...[-0.5, 0.5].map((k) => [DOLL.x + DOLL.w * k, DOLL.y + DOLL.h / 2, DOLL.z] as [number, number, number])], true)
    const size = (feet[1] - head[1]) * (r[0] - l[0])
    check(`${tag}: the doll stands on the desk`, home.at(head[0], (head[1] + feet[1]) / 2) && home.n > size * 0.8 && home.n < size * 1.2, { pixels: home.n, expected: Math.round(size) })
    const body = [feet[0], (head[1] + feet[1]) / 2] as const
    await (phone ? page.touchscreen.tap(...body) : page.mouse.click(...body))
    await page.waitForTimeout(400)
    const over = await page.locator('.desk-canvas canvas').evaluate((e) => e.classList.contains('desk-over'))
    check(`${tag}: a click on it does nothing`, (await stopOf(page)) === '' && !over, [await stopOf(page), over])
    for (const at of ['projects', 'about', 'skills', 'pipelines', ...PLACES.map((p) => `${p.stop}/${p.part}`), 'certificates', 'languages', 'cv', 'cat', 'window']) {
      await page.evaluate((s) => void (location.hash = s), at)
      await page.waitForTimeout(1000)
      const { n } = await pinks(page)
      check(`${tag}: it is gone at #${at}`, n === 0, n)
    }
    await page.evaluate(() => void (location.hash = 'contact'))
    await page.waitForTimeout(2600)
    const cup = await pinks(page)
    const marks = mugMarks(await page.locator('.desk-channels a').count()).map((m) => m.at)
    const hidden = (await onScreen(page, VIEWS.contact, marks)).filter(([x, y]) => cup.at(x, y)).length
    check(`${tag}: at the cup it covers none of the logos`, marks.length > 0 && hidden === 0, { hidden, pixels: cup.n })
    await page.keyboard.press('Escape')
    await page.waitForTimeout(2600)
    if (phone) await slideTo(page, DOLL.x)
    await page.waitForTimeout(400)
    const back = await pinks(page)
    check(`${tag}: it is back on the desk`, back.n > size * 0.8, back.n)
    if (!phone) {
      await page.mouse.click(head[0], head[1] - 6)
      await page.waitForTimeout(400)
      check(`${tag}: a click just over its head reaches the monitor behind it`, (await stopOf(page)) === 'projects', await stopOf(page))
    }
    await ctx.close()
  }))
}

type PhoneGl = { every?: boolean; off?: boolean; look?: readonly [number, number]; uploads?: boolean[]; light?: number[] }
/** A page of the desk whose canvas is drawn as on an Android phone (desk-phone-gl.js). */
async function openPhone(browser: Browser, gl: PhoneGl, opts: BrowserContextOptions) {
  const ctx = await browser.newContext({ isMobile: true, hasTouch: true, ...opts })
  await ctx.addInitScript(`window.deskGl = ${JSON.stringify(gl)}`)
  await ctx.addInitScript({ path: join(import.meta.dirname ?? __dirname, 'desk-phone-gl.js') })
  await ctx.route('**/*', (r) => (['GET', 'HEAD'].includes(r.request().method()) ? r.continue() : r.abort()))
  const page = await ctx.newPage()
  await page.goto(`${BASE}/en?view=desk`, { waitUntil: 'load' })
  await page.waitForSelector('.desk-ready', { timeout: 40_000 })
  return { ctx, page }
}

/** Pixels that differ between two pictures as areas (3 x 3 and more): the thin line along an edge does not count. */
async function areas(a: Buffer, b: Buffer) {
  const [p, q] = await Promise.all([a, b].map((x) => sharp(x).removeAlpha().raw().toBuffer({ resolveWithObject: true })))
  const { width: w, height: h } = p.info
  const other = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) other[i] = +(Math.max(...[0, 1, 2].map((c) => Math.abs(p.data[i * 3 + c] - q.data[i * 3 + c]))) > 24)
  let n = 0
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if ([-1, 0, 1].every((dy) => [-1, 0, 1].every((dx) => other[(y + dy) * w + x + dx]))) n++
  return n
}

/**
 * Phones draw in tiles: what comes between two draw calls of one frame costs them the exact depth inside a pixel, and a thing that lies just over
 * another one can vanish for that frame. The CV on the desk did, for as long as the left monitor was typing.
 */
async function phone(browser: Browser) {
  // The first seconds: the monitor types, so its picture is sent to the graphics chip again and again.
  const size = { width: 390, height: 844 }
  const probe = await open(browser, '/en?view=desk', { viewport: size, isMobile: true, hasTouch: true })
  // The empty margin of the CV, right of its first lines (scripts/desk-scene/scene.py: PAPER).
  const [at] = await onScreen(probe.page, homeStop(size.width / size.height), [[-0.939, 0.7525, 0.095]], true)
  await probe.ctx.close()
  const [first, beside] = await Promise.all([{ look: at }, {}].map((gl) => openPhone(browser, gl, { viewport: size, deviceScaleFactor: 2 })))
  // The second one looks at the doll's face, in the same seconds.
  const view = await slideTo(beside.page, DOLL.x)
  await beside.page.waitForTimeout(300)
  const [face] = await onScreen(beside.page, view, [[DOLL.x, DOLL.y + DOLL.h * 0.72, DOLL.z]], true)
  await beside.page.evaluate((p) => void ((window as unknown as { deskGl: PhoneGl }).deskGl.look = p), face)
  await first.page.waitForTimeout(8500)
  const doll = await beside.page.evaluate(() => (window as unknown as { deskGl: PhoneGl }).deskGl)
  const skin = doll.light ?? []
  const same = skin.filter((v) => Math.abs(v - (skin.at(-1) ?? 0)) <= 3).length
  check('the doll does not flicker while the monitor types', skin.length > 100 && (skin.at(-1) ?? 0) > 100 && same === skin.length && !doll.uploads?.includes(true), { frames: skin.length, same, brightness: skin.at(-1) })
  await beside.ctx.close()
  const { uploads = [], light = [] } = await first.page.evaluate(() => (window as unknown as { deskGl: PhoneGl }).deskGl)
  check('the monitor typed: its picture was sent many times', uploads.length > 60, uploads.length)
  check('no picture is sent in the middle of a frame', !uploads.includes(true), `${uploads.filter(Boolean).length} of ${uploads.length}`)
  // From the first frame that shows the desk; before it the canvas is empty.
  const seen = light.slice(light.findIndex((v) => v > 0))
  const now = seen.at(-1) ?? 0
  const others = seen.filter((v) => Math.abs(v - now) > 12).length
  check('the CV on the desk does not flicker while the monitor types', seen.length > 100 && now > 100 && others === 0, { frames: seen.length, brightness: now, others })
  await first.ctx.close()

  // Anything else may interrupt a frame, too. The worst case, an interruption before every draw call, next to the ordinary picture.
  await Promise.all(([[390, 844, 1.5], [320, 568, 1]] as const).map(async ([width, height, deviceScaleFactor]) => {
    const pages = await Promise.all([{ off: true }, { every: true }].map((gl) => openPhone(browser, gl, { viewport: { width, height }, deviceScaleFactor, reducedMotion: 'reduce' })))
    for (const { page } of pages) await page.addStyleTag({ content: '.desk > :not(.desk-canvas) { visibility: hidden !important; } .desk * { transition: none !important; }' })
    const broken: string[] = []
    for (const stop of ['home', 'doll', ...STOPS]) {
      const [a, b] = await Promise.all(pages.map(async ({ page }) => {
        if (stop === 'doll') await slideTo(page, DOLL.x)
        else if (stop !== 'home') await page.evaluate((s) => void (location.hash = s), stop)
        await page.waitForTimeout(stop === 'home' ? 1500 : 600)
        return page.screenshot()
      }))
      const n = await areas(a, b)
      if (n > 0) broken.push(`${stop}: ${n} pixels`)
    }
    check(`${width}x${height}: nothing vanishes at any stop when a frame is interrupted before every draw call`, broken.length === 0, broken)
    for (const { ctx } of pages) await ctx.close()
  }))
}

async function main() {
  const parts = { layout, input, editor, certs, places, languages, cat, window: windowViews, storage, motion, fallback, links, views, resize, doll, phone, page: homePage }
  const unknown = (ONLY ?? []).filter((p) => !Object.hasOwn(parts, p))
  if (unknown.length > 0) {
    console.error(`No such part: ${unknown.join(', ') || '(empty)'}. There are: ${Object.keys(parts).join(', ')}`)
    process.exit(2)
  }
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: GPU })
  for (const [name, run] of Object.entries(parts)) {
    if (ONLY && !ONLY.includes(name)) continue
    await run(browser).catch((e: unknown) => check(`${name} ran to the end`, false, String(e).slice(0, 400)))
  }
  await browser.close()
  console.log(failed ? `${failed} of ${done} failed` : `all ${done} passed`)
  process.exit(failed || done === 0 ? 1 : 0)
}

void main()
