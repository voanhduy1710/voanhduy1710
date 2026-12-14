import { describe, expect, it } from 'vitest'
import { IDE_BOOT, IDE_IDS, IDE_PROFILES, menuBarLabels, parseIde } from '@/lib/ide'
import { ui } from '@/lib/i18n/ui'

const run = (storage: unknown, document: unknown) => new Function('localStorage', 'document', IDE_BOOT)(storage, document)

describe('parseIde', () => {
  it('falls back to vscode for anything unknown', () => {
    for (const value of [null, undefined, '', 'emacs', 'PyCharm', 'constructor']) expect(parseIde(value)).toBe('vscode')
  })
  it('keeps a known id', () => {
    for (const id of IDE_IDS) expect(parseIde(id)).toBe(id)
  })
})

describe('IDE profiles', () => {
  it('lists the five IDEs in the File menu order', () => {
    expect(IDE_IDS.map((id) => IDE_PROFILES[id].name)).toEqual(['VS Code', 'Cursor', 'Antigravity', 'PyCharm', 'Orca'])
  })
  it('has one menu per top-level item after File', () => {
    for (const id of IDE_IDS) expect(IDE_PROFILES[id].menus).toHaveLength(IDE_PROFILES[id].menuLabels?.length ?? 7)
  })
  it('gives PyCharm and Orca their own menu names and sidebar titles', () => {
    expect(IDE_PROFILES.pycharm.menuLabels).toEqual(['Edit', 'View', 'Navigate', 'Code', 'Refactor', 'Run', 'Tools', 'Window', 'Help'])
    expect(IDE_PROFILES.pycharm.explorerTitle).toBe('Project')
    expect(IDE_PROFILES.orca.explorerTitle).toBe('Workspaces')
  })
})

describe('menuBarLabels', () => {
  it('gives PyCharm its ten top-level menus, File first', () => {
    expect(menuBarLabels(IDE_PROFILES.pycharm, ui('en').menuBar)).toEqual([
      'File', 'Edit', 'View', 'Navigate', 'Code', 'Refactor', 'Run', 'Tools', 'Window', 'Help',
    ])
  })
  it('keeps the localized names for VS Code and the localized File for the others', () => {
    expect(menuBarLabels(IDE_PROFILES.vscode, ui('vi').menuBar)).toEqual(ui('vi').menuBar)
    expect(menuBarLabels(IDE_PROFILES.orca, ui('vi').menuBar)[0]).toBe(ui('vi').menuBar[0])
  })
  it('names the sidebar Project in PyCharm and Workspaces in Orca', () => {
    expect(IDE_PROFILES.pycharm.explorerTitle).toBe('Project')
    expect(IDE_PROFILES.orca.explorerTitle).toBe('Workspaces')
    expect(IDE_PROFILES.vscode.explorerTitle).toBeUndefined()
  })
})

describe('IDE_BOOT', () => {
  const html = () => ({ documentElement: { dataset: {} as Record<string, string> } })
  it('applies the stored IDE before first paint', () => {
    const doc = html()
    run({ getItem: () => 'orca' }, doc)
    expect(doc.documentElement.dataset.ide).toBe('orca')
  })
  it('ignores junk and a blocked localStorage', () => {
    const junk = html()
    run({ getItem: () => 'emacs' }, junk)
    expect(junk.documentElement.dataset.ide).toBeUndefined()
    const blocked = { getItem: () => { throw new Error('denied') } }
    expect(() => run(blocked, html())).not.toThrow()
  })
})
