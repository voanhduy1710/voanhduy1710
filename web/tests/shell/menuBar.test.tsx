// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentType, ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const LABELS = ['File', 'Edit', 'Selection', 'View', 'Go', 'Run', 'Terminal', 'Help'] as const

// IdeState keeps the visit's choice in module scope: load a fresh copy for every test.
let MenuBar: ComponentType<{ labels: readonly string[] }>
let IdeProvider: ComponentType<{ children: ReactNode }>

beforeEach(async () => {
  vi.resetModules()
  window.localStorage.clear()
  delete document.documentElement.dataset.ide
  ;({ MenuBar } = await import('@/components/shell/MenuBar'))
  ;({ IdeProvider } = await import('@/components/shell/IdeState'))
})
afterEach(cleanup)

const setup = () =>
  render(
    <IdeProvider>
      <MenuBar labels={LABELS} />
      <p>outside</p>
    </IdeProvider>,
  )
const top = (name: string) => screen.getByRole('button', { name })
const menu = () => screen.queryByRole('menu')

describe('MenuBar', () => {
  it('File lists the five IDEs with the current one checked', () => {
    setup()
    fireEvent.click(top('File'))
    const items = screen.getAllByRole('menuitemradio')
    expect(items.map((i) => i.textContent)).toEqual(['VS Code', 'Cursor', 'Antigravity', 'PyCharm', 'Orca'].map((n) => expect.stringContaining(n)))
    expect(screen.getByRole('menuitemradio', { name: /VS Code/ }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('menuitemradio', { name: /PyCharm/ }).getAttribute('aria-checked')).toBe('false')
    expect(top('File').getAttribute('aria-expanded')).toBe('true')
  })

  it('choosing PyCharm switches the IDE and closes the menu', () => {
    setup()
    fireEvent.click(top('File'))
    fireEvent.click(screen.getByRole('menuitemradio', { name: /PyCharm/ }))
    expect(document.documentElement.dataset.ide).toBe('pycharm')
    expect(menu()).toBeNull()
    expect(screen.getByRole('button', { name: 'Refactor' })).toBeTruthy()
  })

  it('Edit shows Undo with its shortcut; choosing it only closes the menu', () => {
    setup()
    fireEvent.click(top('Edit'))
    const undo = screen.getByRole('menuitem', { name: /Undo/ })
    expect(undo.textContent).toContain('Ctrl+Z')
    fireEvent.click(undo)
    expect(menu()).toBeNull()
    expect(document.documentElement.dataset.ide).toBe('vscode')
    expect(top('Edit').getAttribute('aria-expanded')).toBe('false')
  })

  it('hovering another top item while a menu is open opens that menu', () => {
    setup()
    fireEvent.mouseEnter(top('View'))
    expect(menu()).toBeNull()
    fireEvent.click(top('Edit'))
    fireEvent.mouseEnter(top('View'))
    expect(screen.getByRole('menuitem', { name: /Command Palette/ })).toBeTruthy()
    expect(screen.queryByRole('menuitem', { name: /Undo/ })).toBeNull()
  })

  it('Escape and an outside click close the menu', () => {
    setup()
    fireEvent.click(top('Edit'))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(menu()).toBeNull()
    expect(document.activeElement).toBe(top('Edit'))
    fireEvent.click(top('Edit'))
    fireEvent.pointerDown(screen.getByText('outside'))
    expect(menu()).toBeNull()
  })

  it('a second click on the open top item closes it', () => {
    setup()
    fireEvent.click(top('Go'))
    fireEvent.click(top('Go'))
    expect(menu()).toBeNull()
  })

  it('arrow keys move between items and between menus', () => {
    setup()
    fireEvent.click(top('Edit'))
    act(() => {
      fireEvent.keyDown(document, { key: 'ArrowDown' })
    })
    expect(document.activeElement?.textContent).toContain('Undo')
    fireEvent.keyDown(document, { key: 'ArrowDown' })
    expect(document.activeElement?.textContent).toContain('Redo')
    fireEvent.keyDown(document, { key: 'ArrowUp' })
    fireEvent.keyDown(document, { key: 'ArrowUp' })
    expect(document.activeElement?.textContent).toContain('Replace')
    fireEvent.keyDown(document, { key: 'ArrowRight' })
    expect(top('Selection').getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('menuitem', { name: /Select All/ })).toBeTruthy()
    fireEvent.keyDown(document, { key: 'ArrowLeft' })
    fireEvent.keyDown(document, { key: 'ArrowLeft' })
    expect(top('File').getAttribute('aria-expanded')).toBe('true')
    fireEvent.keyDown(document, { key: 'ArrowLeft' })
    expect(top('Help').getAttribute('aria-expanded')).toBe('true')
  })
})
