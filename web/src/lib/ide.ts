/** The IDE looks the File menu switches between. Pure data: used by the shell, the boot script and the tests. */
import { IN_MONITOR } from './desk/embed'

export const IDE_IDS = ['vscode', 'cursor', 'antigravity', 'pycharm', 'orca'] as const
export type IdeId = (typeof IDE_IDS)[number]

export type MenuEntry = { label: string; shortcut?: string } | 'separator'

export type IdeProfile = {
  id: IdeId
  name: string
  /** File-menu icon and title-bar mark. */
  logo: string
  /** Top-level menus after File. Their items are decorative: choosing one only closes the menu. */
  menus: readonly (readonly MenuEntry[])[]
  /** Names of those menus; undefined = the localized VS Code names. */
  menuLabels?: readonly string[]
  activityBar: 'left' | 'top'
  /** Sidebar header; undefined = the localized "Explorer". */
  explorerTitle?: string
}

const e = (label: string, shortcut?: string): MenuEntry => ({ label, shortcut })
const S = 'separator' as const

const edit = [e('Undo', 'Ctrl+Z'), e('Redo', 'Ctrl+Y'), S, e('Cut', 'Ctrl+X'), e('Copy', 'Ctrl+C'), e('Paste', 'Ctrl+V'), S, e('Find', 'Ctrl+F'), e('Replace', 'Ctrl+H')]
const selection = [e('Select All', 'Ctrl+A'), e('Expand Selection', 'Shift+Alt+→'), e('Shrink Selection', 'Shift+Alt+←'), S, e('Copy Line Down', 'Shift+Alt+↓'), e('Move Line Up', 'Alt+↑'), e('Add Cursor Below', 'Ctrl+Alt+↓')]
const view = [e('Command Palette…', 'Ctrl+Shift+P'), e('Open View…'), S, e('Explorer', 'Ctrl+Shift+E'), e('Search', 'Ctrl+Shift+F'), e('Source Control', 'Ctrl+Shift+G'), e('Extensions', 'Ctrl+Shift+X'), S, e('Problems', 'Ctrl+Shift+M'), e('Word Wrap', 'Alt+Z')]
const go = [e('Back', 'Alt+←'), e('Forward', 'Alt+→'), S, e('Go to File…', 'Ctrl+P'), e('Go to Symbol…', 'Ctrl+Shift+O'), e('Go to Definition', 'F12'), e('Go to Line…', 'Ctrl+G')]
const run = [e('Start Debugging', 'F5'), e('Run Without Debugging', 'Ctrl+F5'), e('Stop Debugging', 'Shift+F5'), S, e('Add Configuration…'), e('Toggle Breakpoint', 'F9')]
const terminal = [e('New Terminal', 'Ctrl+Shift+`'), e('Split Terminal', 'Ctrl+Shift+5'), S, e('Run Task…'), e('Run Build Task…', 'Ctrl+Shift+B'), e('Configure Tasks…')]
const help = [e('Welcome'), e('Show All Commands', 'Ctrl+Shift+P'), e('Documentation'), S, e('Keyboard Shortcuts Reference'), e('About')]
const windowMenu = [e('Minimize', 'Ctrl+M'), e('Zoom'), S, e('New Window', 'Ctrl+Shift+N')]

/** Edit, Selection, View, Go, Run, Terminal, Help. */
const vsMenus = [edit, selection, view, go, run, terminal, help]

export const IDE_PROFILES: Record<IdeId, IdeProfile> = {
  vscode: { id: 'vscode', name: 'VS Code', logo: '/vscode_icon.webp', menus: vsMenus, activityBar: 'left' },
  cursor: {
    id: 'cursor',
    name: 'Cursor',
    logo: '/logos/ide/cursor.svg',
    menuLabels: ['Edit', 'Selection', 'View', 'Go', 'Run', 'Terminal', 'Window', 'Help'],
    menus: [edit, selection, view, go, run, terminal, windowMenu, help],
    activityBar: 'top',
    explorerTitle: 'voanhduy1710',
  },
  antigravity: { id: 'antigravity', name: 'Antigravity', logo: '/logos/ide/antigravity.svg', menus: vsMenus, activityBar: 'left' },
  pycharm: {
    id: 'pycharm',
    name: 'PyCharm',
    logo: '/logos/ide/pycharm.svg',
    menuLabels: ['Edit', 'View', 'Navigate', 'Code', 'Refactor', 'Run', 'Tools', 'Window', 'Help'],
    menus: [
      edit,
      [e('Tool Windows'), e('Appearance'), S, e('Quick Definition', 'Ctrl+Shift+I'), e('Recent Files', 'Ctrl+E')],
      [e('Back', 'Ctrl+Alt+←'), e('Class…', 'Ctrl+N'), e('File…', 'Ctrl+Shift+N'), e('Symbol…', 'Ctrl+Alt+Shift+N')],
      [e('Override Methods…', 'Ctrl+O'), e('Generate…', 'Alt+Insert'), S, e('Reformat Code', 'Ctrl+Alt+L'), e('Optimize Imports', 'Ctrl+Alt+O')],
      [e('Rename…', 'Shift+F6'), e('Change Signature…', 'Ctrl+F6'), S, e('Extract Method…', 'Ctrl+Alt+M'), e('Move…', 'F6')],
      [e('Run', 'Shift+F10'), e('Debug', 'Shift+F9'), S, e('Edit Configurations…'), e('Stop', 'Ctrl+F2')],
      [e('Python Interpreter'), e('Python Console…'), S, e('HTTP Client'), e('Generate Docs…')],
      [e('Layouts'), e('Active Tool Window'), S, e('Editor Tabs')],
      [e('Find Action…', 'Ctrl+Shift+A'), e('Keyboard Shortcuts PDF'), S, e('About')],
    ],
    activityBar: 'left',
    explorerTitle: 'Project',
  },
  orca: {
    id: 'orca',
    name: 'Orca',
    logo: '/logos/ide/orca.svg',
    menuLabels: ['Edit', 'View', 'Window', 'Help'],
    menus: [edit, [e('Toggle Sidebar', 'Ctrl+B'), e('Toggle File Panel', 'Ctrl+L'), e('Zoom In', 'Ctrl+=')], windowMenu, [e('Documentation'), e('About')]],
    activityBar: 'top',
    explorerTitle: 'Workspaces',
  },
}

export const IDE_STORAGE_KEY = 'ide'

/** The menu row's top-level names: the localized VS Code ones, or the IDE's own after the localized File. */
export function menuBarLabels(profile: IdeProfile, localized: readonly string[]): readonly string[] {
  return profile.menuLabels ? [localized[0], ...profile.menuLabels] : localized
}

export function parseIde(value: unknown): IdeId {
  return IDE_IDS.find((id) => id === value) ?? 'vscode'
}

/** Sets `<html data-ide>` from the stored choice before the first paint. A blocked localStorage is ignored. The desk's monitor always shows VS Code. */
export const IDE_BOOT = `try{var i=${IN_MONITOR}?null:localStorage.getItem(${JSON.stringify(IDE_STORAGE_KEY)});if(${JSON.stringify(IDE_IDS)}.indexOf(i)>=0)document.documentElement.dataset.ide=i}catch(e){}`
