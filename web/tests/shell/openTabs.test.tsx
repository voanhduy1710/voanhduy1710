// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Nav } from '@/lib/nav'

vi.mock('next/navigation', () => ({ usePathname: () => '/en/a', useRouter: () => ({ push: () => {} }) }))
vi.mock('@/lib/nav', () => {
  const pages = ['a', 'b'].map((id) => ({ id, href: `/en/${id}`, label: id }))
  return { navPages: () => pages, findNavPage: (_: unknown, path: string) => pages.find((p) => p.href === path) }
})

const nav = {} as Nav
let tabs: typeof import('@/components/shell/useOpenTabs')
beforeEach(async () => {
  vi.resetModules()
  tabs = await import('@/components/shell/useOpenTabs')
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  sessionStorage.clear()
})
const ids = (r: { current: { pages: { id: string }[] } }) => r.current.pages.map((p) => p.id)

describe('open tabs', () => {
  it('are kept in sessionStorage', () => {
    const { result } = renderHook(() => tabs.useOpenTabs(nav))
    act(() => tabs.openTab('b'))
    expect(ids(result)).toEqual(['a', 'b'])
    expect(JSON.parse(sessionStorage.getItem('vsc-tabs') ?? '')).toEqual(['a', 'b'])
  })

  it.each([
    ['blocked (cookies off)', new DOMException('blocked', 'SecurityError'), true],
    ['full', new DOMException('full', 'QuotaExceededError'), false],
  ])('work in memory when storage is %s', (_, error, reading) => {
    const fail = () => {
      throw error
    }
    vi.stubGlobal('sessionStorage', { getItem: reading ? fail : () => null, setItem: fail, clear: () => {} })
    const { result } = renderHook(() => tabs.useOpenTabs(nav))
    expect(ids(result)).toEqual(['a'])
    act(() => tabs.openTab('b'))
    expect(ids(result)).toEqual(['a', 'b'])
  })
})

describe('on the monitor of the 3D desk', () => {
  it('tabs start empty and stay out of the storage it shares with the page around it', () => {
    sessionStorage.setItem('vsc-tabs', '["b"]')
    vi.stubGlobal('top', {}) // in a frame
    const { result } = renderHook(() => tabs.useOpenTabs(nav))
    expect(ids(result)).toEqual(['a'])
    expect(sessionStorage.getItem('vsc-tabs')).toBe('["b"]')
  })
})
