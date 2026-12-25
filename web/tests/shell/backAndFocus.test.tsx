// @vitest-environment jsdom
import { Activity } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RevealOnView } from '@/components/home/RevealOnView'
import { ActivityBar, type ActivityLabels } from '@/components/shell/ActivityBar'
import { AssistantButton, ChatPanel } from '@/components/shell/ChatPanel'
import { ChatProvider } from '@/components/shell/ChatState'
import { ReadingPositionRestore } from '@/components/shell/ReadingPositionRestore'
import { SidebarProvider, useSidebar } from '@/components/shell/SidebarState'
import { SkipLink } from '@/components/shell/SkipLink'
import { ui } from '@/lib/i18n/ui'

const nav = vi.hoisted(() => ({ path: '/en' }))
vi.mock('next/navigation', () => ({ usePathname: () => nav.path, useRouter: () => ({ prefetch() {} }) }))

const t = ui('en')

beforeEach(() => {
  nav.path = '/en'
  history.replaceState(null, '', '/en')
  sessionStorage.clear()
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
  // jsdom has no layout: the pane has boxes, and is 5,000 px high inside.
  Element.prototype.getClientRects = () => [{}] as never
  Element.prototype.scrollTo = function (this: Element, o?: ScrollToOptions | number) {
    if (typeof o === 'object') this.scrollTop = o.top ?? 0
  } as never
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Back returns to the place on the page', () => {
  const App = () => (
    <>
      <main id="editor" />
      <ReadingPositionRestore />
    </>
  )
  const pane = () => document.getElementById('editor')!
  const scroll = (top: number) => {
    pane().scrollTop = top
    fireEvent.scroll(pane())
  }

  it('home, a project, Back; and a link to the same page starts where Next puts it', async () => {
    const { rerender } = render(<App />)
    const go = async (path: string, how: 'link' | 'back') => {
      if (how === 'link') history.pushState(null, '', path)
      else {
        // As Next does: the other page is on the screen before any later popstate listener runs.
        history.back()
        await new Promise((r) => window.addEventListener('popstate', r, { once: true, capture: true }))
      }
      expect(location.pathname).toBe(path)
      nav.path = path
      rerender(<App />)
    }
    scroll(2726)
    await go('/en/projects/caro-app', 'link')
    pane().scrollTop = 0
    scroll(0)
    scroll(300)
    await go('/en', 'back')
    expect(pane().scrollTop).toBe(2726)

    await go('/en/projects/caro-app', 'link')
    scroll(40)
    await go('/en', 'link')
    expect(pane().scrollTop).toBe(40)
  })
})

describe('section titles', () => {
  it('a hidden title that is on the screen when the page comes back is shown', () => {
    vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} })
    let top = 5000
    Element.prototype.getBoundingClientRect = () => ({ top, bottom: top + 40 }) as DOMRect
    const page = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <RevealOnView>Skills</RevealOnView>
      </Activity>
    )
    const { container, rerender } = render(page('visible'))
    const el = container.firstElementChild as HTMLElement
    expect(el.dataset.reveal).toBe('hidden')
    // Next keeps the page while the visitor is on another one, and shows it again later.
    rerender(page('hidden'))
    top = 100
    rerender(page('visible'))
    expect(el.dataset.reveal).toBe('shown')
  })
})

describe('keyboard', () => {
  it('the skip link moves the focus into the page', () => {
    render(
      <>
        <SkipLink label={t.skipToContent} />
        <main id="editor" tabIndex={-1} />
      </>,
    )
    fireEvent.click(screen.getByRole('link', { name: t.skipToContent }))
    expect(document.activeElement?.id).toBe('editor')
    expect(location.hash).toBe('')
  })

  it.each(['Escape', 'the close button'])('the chat closes with %s and gives the focus back to its button', (how) => {
    render(
      <ChatProvider>
        <AssistantButton assistant="claude" label={t.chatOpen} />
        <ChatPanel lang="en" />
      </ChatProvider>,
    )
    const opener = screen.getByRole('button', { name: t.chatOpen })
    opener.focus()
    fireEvent.click(opener)
    const input = screen.getByRole('textbox', { name: t.chatMessage })
    expect(document.activeElement).toBe(input)
    if (how === 'Escape') fireEvent.keyDown(input, { key: 'Escape' })
    else fireEvent.click(screen.getByRole('button', { name: t.chatClose }))
    expect(screen.queryByRole('textbox', { name: t.chatMessage })).toBeNull()
    expect(document.activeElement).toBe(opener)
  })

  it('a menu of the icon bar gives the focus back on Escape', () => {
    const labels = new Proxy({ auth: {} }, { get: (o, k) => (k === 'auth' ? o.auth : `label-${String(k)}`) }) as unknown as ActivityLabels
    render(
      <SidebarProvider>
        <ActivityBar lang="en" links={{ github: 'https://github.com/x', cv: { label: 'CV', href: '/cv.pdf' }, projectCount: 1 }} labels={labels} />
      </SidebarProvider>,
    )
    const button = screen.getByRole('button', { name: 'label-settings' })
    fireEvent.click(button)
    const link = screen.getByRole('menuitem')
    link.focus()
    fireEvent.keyDown(link, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(button)
  })

  it("the phone's explorer closes with Escape and gives the focus back", () => {
    const Probe = () => {
      const { toggle, mobileOpen } = useSidebar()
      return <button onClick={toggle}>{mobileOpen ? 'open' : 'closed'}</button>
    }
    render(
      <SidebarProvider>
        <Probe />
        <input aria-label="inside" />
      </SidebarProvider>,
    )
    const button = screen.getByRole('button')
    button.focus()
    fireEvent.click(button)
    expect(button.textContent).toBe('open')
    screen.getByLabelText('inside').focus()
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(button.textContent).toBe('closed')
    expect(document.activeElement).toBe(button)
  })
})
