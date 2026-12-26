// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadDeskData } from '@/lib/desk/load'
import { deskStrings } from '@/lib/desk/strings'

// The 3D scene itself: only that it is there, and a way to make it fail.
vi.mock('next/dynamic', () => ({
  default: () =>
    function Scene({ onError }: { onError?: (why: 'load' | 'device') => void }) {
      return <button data-scene onClick={() => onError?.('device')} />
    },
}))
vi.mock('@/components/home/ContactForm', () => ({ ContactForm: () => null }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ prefetch() {} }), usePathname: () => location.pathname }))

const s = deskStrings('en')
const data = { en: loadDeskData('en'), vi: loadDeskData('vi') }
const { loading, loadFailed, deviceFailed, tryAgain, close } = s
const labels = { loading, loadFailed, deviceFailed, tryAgain, close }

let DeskGate: typeof import('@/components/desk/DeskGate').DeskGate
let ViewSwitch: typeof import('@/components/shell/ViewSwitch').ViewSwitch
const asked = vi.fn((url: string) => Promise.resolve(Response.json(data[url.slice(1, 3) as 'en' | 'vi'])))
beforeEach(async () => {
  vi.resetModules()
  localStorage.clear()
  history.replaceState(null, '', '/en')
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('scrollTo', () => {})
  Element.prototype.scrollTo = () => {}
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  HTMLCanvasElement.prototype.getContext = (() => ({ getExtension: () => null })) as never
  asked.mockClear()
  vi.stubGlobal('fetch', asked)
  vi.stubGlobal('requestIdleCallback', (cb: () => void) => window.setTimeout(cb, 0))
  vi.stubGlobal('cancelIdleCallback', (id: number) => window.clearTimeout(id))
  ;({ DeskGate } = await import('@/components/desk/DeskGate'))
  ;({ ViewSwitch } = await import('@/components/shell/ViewSwitch'))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/** The home page as somebody opens it: the way to the desk, and the "3D" button of the title bar. */
function visit(address: string) {
  cleanup()
  history.pushState(null, '', address)
  const lang = address.slice(1, 3) as 'en' | 'vi'
  return render(
    <>
      <ViewSwitch label="View in 3D" />
      <DeskGate lang={lang} name={data[lang].name} title={data[lang].title} labels={labels} />
    </>,
  )
}
const scene = () => document.querySelector<HTMLElement>('[data-scene]')
const to3d = () => screen.findByRole('button', { name: 'View in 3D' })
const to2d = () => screen.findByRole('button', { name: s.view2d })
const popped = () => new Promise((r) => window.addEventListener('popstate', r, { once: true }))
const back = () =>
  act(async () => {
    const pop = popped()
    history.back()
    await pop
  })

describe('2D and 3D', () => {
  it('a plain address is 2D and asks for nothing; the button opens the desk, its "2D" closes it', async () => {
    visit('/en')
    const button = await to3d()
    expect(button.textContent).toBe('3D')
    expect(scene()).toBeNull()
    expect(document.documentElement.dataset.desk).toBeUndefined()
    expect(asked).not.toHaveBeenCalled()
    fireEvent.click(button)
    expect(document.documentElement.dataset.desk).toBe('on')
    await waitFor(() => expect(scene()).not.toBeNull())
    expect(location.search).toBe('?view=desk')
    await act(async () => {
      const pop = popped()
      fireEvent.click(await to2d())
      await pop
    })
    expect([scene(), location.search, document.documentElement.dataset.desk]).toEqual([null, '', undefined])
    expect(document.activeElement).toBe(await to3d())
  })

  it('the pointer on the button fetches ahead, once', async () => {
    visit('/en')
    fireEvent.pointerEnter(await to3d())
    await waitFor(() => expect(asked).toHaveBeenCalledTimes(1))
    fireEvent.pointerEnter(await to3d())
    expect(asked.mock.calls.map((c) => c[0])).toEqual(['/en/desk.json'])
    expect(scene()).toBeNull()
  })

  it('an address with ?view=desk opens the desk, in its language; the next plain one is 2D again', async () => {
    visit('/vi?view=desk')
    await waitFor(() => expect(scene()).not.toBeNull())
    expect(document.querySelector('.desk')?.getAttribute('lang')).toBe('vi')
    visit('/en')
    await to3d()
    expect(scene()).toBeNull()
  })

  it('no button on other pages, and none without WebGL', async () => {
    visit('/en/cv')
    await act(() => new Promise((r) => setTimeout(r, 20)))
    expect(document.querySelector('.view-switch')).toBeNull()
    HTMLCanvasElement.prototype.getContext = (() => null) as never
    visit('/en?view=desk')
    await act(() => new Promise((r) => setTimeout(r, 20)))
    expect([document.querySelector('.view-switch'), scene(), asked.mock.calls.length]).toEqual([null, null, 0])
  })

  it('a scene that fails leaves the 2D page with a message', async () => {
    visit('/en?view=desk')
    await waitFor(() => expect(scene()).not.toBeNull())
    fireEvent.click(scene()!)
    expect(scene()).toBeNull()
    expect(screen.getByText(deviceFailed)).toBeTruthy()
    expect(screen.getByRole('button', { name: tryAgain })).toBeTruthy()
    expect(location.search).toBe('')
  })

  it('and so does data that does not arrive', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    asked.mockImplementationOnce(() => Promise.resolve(new Response(null, { status: 500 })))
    visit('/en?view=desk')
    expect(await screen.findByText(loadFailed)).toBeTruthy()
    vi.restoreAllMocks()
  })
})

describe('Back on the desk', () => {
  const menu = (name: string) => screen.getByRole('button', { name, pressed: false })

  it.each([
    ['one certificate', '#certificates', '#certificates/1', s.navCerts],
    ['a place on the wall', '#skills', '#skills/data', s.navSkills],
  ])('from %s to Contact: Back shows the desk, not the panel before', async (_, stop, part, name) => {
    visit('/en?view=desk')
    await to2d()
    fireEvent.click(menu(name))
    expect(location.hash).toBe(stop)
    // As a click on it does: one more step.
    act(() => {
      history.pushState({ ...history.state, up: 2, part: true }, '', part)
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    fireEvent.click(menu(s.navContact))
    await waitFor(() => expect(location.hash).toBe('#contact'))
    expect(screen.getByRole('heading', { name: s.panelTitles.contact })).toBeTruthy()
    await back()
    expect(location.hash).toBe('')
  })
})
