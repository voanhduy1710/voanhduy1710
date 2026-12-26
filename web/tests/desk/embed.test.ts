// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyStoredSidebarWidth, SIDEBAR_WIDTH_BOOT, SIDEBAR_WIDTH_VAR } from '@/components/shell/sidebarWidth'
import { EMBED_BOOT, isEmbedded } from '@/lib/desk/embed'
import { IDE_BOOT } from '@/lib/ide'

const html = document.documentElement
const push = history.pushState
/** `parent` as a frame sees it: of this site, or of another one. */
function inFrame(foreign: boolean) {
  vi.stubGlobal('top', {})
  vi.stubGlobal('parent', foreign ? Object.defineProperty({}, 'document', { get: () => { throw new DOMException('cross-origin', 'SecurityError') } }) : { document })
}
const boot = () => [EMBED_BOOT, IDE_BOOT, SIDEBAR_WIDTH_BOOT].forEach((s) => new Function(s)())
const width = () => html.style.getPropertyValue(SIDEBAR_WIDTH_VAR)

afterEach(() => {
  vi.unstubAllGlobals()
  history.pushState = push
  localStorage.clear()
  delete html.dataset.embed
  delete html.dataset.ide
  html.removeAttribute('style')
})

describe('the window on the desk\'s monitor', () => {
  it('takes neither the stored look nor the stored width, and adds nothing to the history', () => {
    localStorage.setItem('ide', 'pycharm')
    localStorage.setItem('vsc-sidebar-width', '420')
    inFrame(false)
    boot()
    applyStoredSidebarWidth()
    expect([isEmbedded(), html.dataset.embed, html.dataset.ide, width()]).toEqual([true, 'on', undefined, ''])
    const steps = history.length
    history.pushState({ a: 1 }, '', '/en/readme')
    expect([history.length, location.pathname]).toEqual([steps, '/en/readme'])
  })

  it.each([
    ['on its own', () => {}],
    ['in a frame of another site', () => inFrame(true)],
  ])('%s the page is the ordinary one', (_, place) => {
    localStorage.setItem('ide', 'pycharm')
    localStorage.setItem('vsc-sidebar-width', '420')
    place()
    boot()
    expect([isEmbedded(), html.dataset.embed, html.dataset.ide, width()]).toEqual([false, undefined, 'pycharm', '420px'])
    expect(history.pushState).toBe(push)
  })
})
