'use client'

import Image from 'next/image'
import type { IdeId } from '@/lib/ide'
import {
  BranchIcon,
  ChevronDownIcon,
  DebugIcon,
  LayoutPanelIcon,
  LayoutSecondaryIcon,
  LayoutSidebarIcon,
  MinimizeIcon,
  PlayIcon,
  RestoreIcon,
  WindowCloseIcon,
} from './icons'
import { useChat } from './ChatState'
import { useIde } from './IdeState'
import { MenuBar } from './MenuBar'
import { useSidebar } from './SidebarState'
import { ViewSwitch } from './ViewSwitch'

export type TitleBarLabels = {
  menuBar: readonly string[]
  portfolio: string
  toggleSidebar: string
  togglePanel: string
  toggleSecondarySidebar: string
  minimize: string
  restore: string
  closeWindow: string
  currentFile: string
  agentManager: string
  run: string
  debug: string
  view3d: string
}

const layoutIcon = 'flex h-full w-[1.77rem] items-center justify-center text-vsc-icon hover:bg-vsc-hover hover:text-white'
const windowButton = 'flex h-full w-[46px] max-md:hidden items-center justify-center text-vsc-window-icon hover:text-white'
/** A PyCharm title-bar widget (project, branch, run configuration). Decorative. */
const widget = 'ide-only ide-wide pycharm h-[1.46rem] shrink-0 items-center gap-[0.31rem] rounded-[6px] px-[0.42rem] text-(length:--ui-text) whitespace-nowrap text-vsc-text hover:bg-vsc-hover'
const runButton = 'ide-only ide-wide pycharm size-[1.46rem] shrink-0 items-center justify-center rounded-[6px] text-[#5fb865] hover:bg-vsc-hover'

/** The centred window title of each look; PyCharm shows widgets instead. */
function windowTitle(ide: IdeId, ideName: string, name: string, portfolio: string): string {
  switch (ide) {
    case 'vscode':
      return `${name} - ${portfolio}`
    case 'pycharm':
      return ''
    case 'orca':
      return 'voanhduy1710 · main'
    default:
      return `${name} - ${portfolio} - ${ideName}`
  }
}

/**
 * Windows-style title bar: the active IDE's mark (VS Code: owner-supplied `public/vscode_icon.webp`), the menu row,
 * the centred window title, the look's own decorative widgets (PyCharm project/branch/run, Antigravity's Agent
 * Manager), layout toggles (the first one shows/hides the sidebar) and decorative window controls.
 */
/** Three-line menu icon (phones only). */
function MobileMenuIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden className={className}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  )
}

export function TitleBar({ name, labels }: { name: string; labels: TitleBarLabels }) {
  const { toggle, desktopOpen, mobileOpen } = useSidebar()
  const { ide, profile } = useIde()
  const chat = useChat()
  const title = windowTitle(ide, profile.name, name, labels.portfolio)
  return (
    <header className="grid h-(--ui-titlebar) shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center border-b border-vsc-border bg-vsc-titlebar font-ui select-none print:hidden">
      <div className="flex min-w-0 items-center gap-[0.1rem] pl-[0.42rem] max-md:pl-0">
        {/* Phones: the sidebar opens from here (the activity bar is hidden there). */}
        <button
          type="button"
          onClick={toggle}
          title={labels.toggleSidebar}
          aria-label={labels.toggleSidebar}
          aria-controls="explorer"
          aria-expanded={mobileOpen}
          className="flex h-(--ui-titlebar) w-11 shrink-0 items-center justify-center text-vsc-icon hover:bg-vsc-hover hover:text-white md:hidden"
        >
          <MobileMenuIcon className="size-5" />
        </button>
        <Image src={profile.logo} alt="" width={20} height={20} unoptimized loading="eager" className="mr-[0.42rem] size-[1.04rem] shrink-0 object-contain" />
        <span className="truncate text-sm font-medium text-vsc-heading md:hidden">{name}</span>
        <MenuBar labels={labels.menuBar} />
        <span aria-hidden data-deco className={`${widget} ml-[0.42rem]`}>
          <span className="flex size-[1.04rem] items-center justify-center rounded-[5px] bg-[#c77d55] text-[0.52rem] font-bold text-white">V</span>
          voanhduy1710
          <ChevronDownIcon className="size-[0.73rem]" />
        </span>
        <span aria-hidden data-deco className={widget}>
          <BranchIcon className="size-[0.73rem]" />
          main
          <ChevronDownIcon className="size-[0.73rem]" />
        </span>
      </div>
      <p className="truncate px-2 text-(length:--ui-text-title) text-vsc-title-text max-sm:hidden">{title}</p>
      <div className="flex h-full items-center justify-end max-sm:col-start-3">
        <ViewSwitch label={labels.view3d} />
        <span aria-hidden data-deco className={widget}>
          {labels.currentFile}
          <ChevronDownIcon className="size-[0.73rem]" />
        </span>
        <span aria-hidden data-deco title={labels.run} className={runButton}>
          <PlayIcon className="size-(--ui-icon)" />
        </span>
        <span aria-hidden data-deco title={labels.debug} className={`${runButton} mr-[0.42rem]`}>
          <DebugIcon className="size-(--ui-icon)" />
        </span>
        <span
          aria-hidden
          data-deco
          className="ide-only ide-wide antigravity mr-[0.31rem] h-[1.15rem] shrink-0 items-center rounded-[6px] border border-vsc-menu-border px-[0.52rem] text-(length:--ui-text) whitespace-nowrap text-vsc-text hover:bg-vsc-hover"
        >
          {labels.agentManager}
        </span>
        <button
          type="button"
          onClick={toggle}
          title={labels.toggleSidebar}
          aria-label={labels.toggleSidebar}
          aria-controls="explorer"
          aria-pressed={desktopOpen || mobileOpen}
          className={`${layoutIcon} max-md:hidden`}
        >
          <LayoutSidebarIcon className="size-(--ui-icon)" />
        </button>
        <span aria-hidden data-deco title={labels.togglePanel} className={`${layoutIcon} max-md:hidden`}>
          <LayoutPanelIcon className="size-(--ui-icon)" />
        </span>
        {/* The secondary side bar is the chat (Claude or ChatGPT). */}
        <button
          type="button"
          onClick={() => chat.toggle()}
          title={labels.toggleSecondarySidebar}
          aria-label={labels.toggleSecondarySidebar}
          aria-controls="claude-chat"
          aria-pressed={chat.open}
          className={`${layoutIcon} max-md:hidden`}
        >
          <LayoutSecondaryIcon className="size-(--ui-icon)" />
        </button>
        <span aria-hidden className="w-[0.52rem] max-md:hidden" />
        <span aria-hidden data-deco title={labels.minimize} className={`${windowButton} hover:bg-vsc-hover`}>
          <MinimizeIcon className="size-[10px] shrink-0" />
        </span>
        <span aria-hidden data-deco title={labels.restore} className={`${windowButton} hover:bg-vsc-hover`}>
          <RestoreIcon className="size-[10px] shrink-0" />
        </span>
        <span aria-hidden data-deco title={labels.closeWindow} className={`${windowButton} hover:bg-[#e81123]`}>
          <WindowCloseIcon className="size-[10px] shrink-0" />
        </span>
      </div>
    </header>
  )
}
