// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { inertOutside } from '@/lib/desk/inert'
import { FrameWatch, HIGH, LOW, pickQuality } from '@/lib/desk/quality'
import { addressOf, DESK_BOOT, isDeskAddress } from '@/lib/desk/view'

const html = document.documentElement
const gl = (works: boolean) => vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue((works ? { getExtension: () => null } : null) as never)
const at = () => location.pathname + location.search + location.hash
const popped = () => new Promise((r) => window.addEventListener('popstate', r, { once: true }))
/** A fresh copy of the module, as on a fresh page. */
const fresh = async (address: string) => {
  vi.resetModules()
  history.replaceState({ place: 7 }, '', address)
  return import('@/lib/desk/view')
}
afterEach(() => vi.restoreAllMocks())

describe('the view is in the address and nowhere else', () => {
  it('only ?view=desk is the desk; the way there and back keeps the rest of the query', () => {
    expect(['', '?view=desk', '?a=1&view=desk', '?view=2d', '?view=simple', '?desk'].map(isDeskAddress)).toEqual([false, true, true, false, false, false])
    expect(addressOf('desk', { pathname: '/en', search: '' })).toBe('/en?view=desk')
    expect(addressOf('desk', { pathname: '/vi', search: '?quality=low' })).toBe('/vi?quality=low&view=desk')
    expect(addressOf('2d', { pathname: '/en', search: '?view=desk' })).toBe('/en')
    expect(addressOf('2d', { pathname: '/en', search: '?view=desk&quality=low' })).toBe('/en?quality=low')
  })

  it('a plain address is 2D, also after the desk was open; without WebGL every address is', async () => {
    gl(true)
    const v = await fresh('/en')
    expect(v.homeView()).toBe('2d')
    v.openDesk()
    expect([at(), v.homeView()]).toEqual(['/en?view=desk', 'desk'])
    expect((await fresh('/en')).homeView()).toBe('2d')
    expect([localStorage.length, sessionStorage.length]).toEqual([0, 0])
    vi.restoreAllMocks()
    gl(false)
    expect((await fresh('/en?view=desk')).homeView()).toBe('2d')
  })

  it('"2D" goes back to the entry the desk was opened from, from any depth', async () => {
    gl(true)
    const v = await fresh('/en#projects')
    const told = vi.fn()
    const off = v.onHomeView(told)
    v.openDesk()
    expect([at(), told.mock.calls.length]).toEqual(['/en?view=desk', 1])
    history.pushState(v.added({ desk: true, up: 1 }), '', '#skills')
    history.pushState(v.added({ desk: true, up: 2, part: true }), '', '#skills/data')
    const pop = popped()
    v.closeDesk()
    await pop
    expect([at(), history.state]).toEqual(['/en#projects', { place: 7 }])
    expect(told).toHaveBeenCalledTimes(2)
    off()
  })

  it('opened by an address there is no such entry: this one becomes the 2D page', async () => {
    gl(true)
    const v = await fresh('/vi?view=desk#skills')
    const steps = history.length
    v.closeDesk()
    expect([at(), history.state, history.length]).toEqual(['/vi', { place: 7 }, steps])
  })

  it('a desk that failed leaves the address too', async () => {
    gl(true)
    const v = await fresh('/en?view=desk#skills')
    v.giveUpDesk()
    expect([at(), v.homeView()]).toEqual(['/en', '2d'])
  })
})

describe('boot script', () => {
  it('shows the cover on a desk address with WebGL, and does nothing anywhere else', () => {
    for (const works of [true, false])
      for (const q of ['', '?view=desk', '?view=simple', '?view=junk']) {
        const asked = gl(works)
        history.replaceState(null, '', `/en${q}`)
        delete html.dataset.desk
        new Function(DESK_BOOT)()
        expect(html.dataset.desk === 'on', `${works} ${q}`).toBe(works && q === '?view=desk')
        // Asking for WebGL costs time, so not on a 2D address.
        if (q !== '?view=desk') expect(asked).not.toHaveBeenCalled()
        vi.restoreAllMocks()
      }
    delete html.dataset.desk
  })
})

describe('inertOutside', () => {
  it('makes only the rest of the page inert and restores exactly that', () => {
    document.body.innerHTML = '<nav></nav><main><p></p><div id="keep"><b></b></div><aside inert></aside></main>'
    const q = (s: string) => document.querySelector(s) as HTMLElement
    q('aside').inert = true
    const undo = inertOutside(q('#keep'))
    expect([q('nav').inert, q('p').inert]).toEqual([true, true])
    expect([!!q('main').inert, !!q('#keep').inert, !!q('b').inert]).toEqual([false, false, false])
    undo()
    expect([q('nav').inert, q('p').inert, q('aside').inert]).toEqual([false, false, true])
  })
})

describe('quality', () => {
  const pc = { width: 1440, height: 900, devicePixelRatio: 1, coarsePointer: false, hardwareConcurrency: 8, deviceMemory: 8 }
  it('uses the light tier on phones and weak machines', () => {
    expect(pickQuality(pc)).toBe(HIGH)
    expect(pickQuality({ ...pc, width: 390, height: 844, coarsePointer: true })).toBe(LOW)
    expect(pickQuality({ ...pc, hardwareConcurrency: 4 })).toBe(LOW)
    expect(pickQuality({ ...pc, deviceMemory: 2 })).toBe(LOW)
    expect(pickQuality({ ...pc, override: 'low' })).toBe(LOW)
    expect(pickQuality({ ...pc, deviceMemory: 2, override: 'high' })).toBe(HIGH)
  })
  it('drops only after three slow seconds in a row', () => {
    const feed = (w: FrameWatch, fps: number, seconds: number) => Array.from({ length: Math.ceil(fps * seconds) }, () => w.push(1 / fps)).filter(Boolean).length
    expect(feed(new FrameWatch(), 60, 20)).toBe(0)
    expect(feed(new FrameWatch(), 20, 5)).toBe(1)
    const w = new FrameWatch()
    feed(w, 20, 2.6)
    expect(feed(w, 60, 5)).toBe(0)
    const hidden = new FrameWatch()
    expect(Array.from({ length: 20 }, () => hidden.push(2)).some(Boolean)).toBe(false)
  })
})
