'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Lang } from '@/lib/content/types'
import { AccountAuthItems, AuthDialogHost, preloadAuthDialog, type AuthDialogKind, type AuthMenuLabels } from './AccountAuth'
import {
  AccountIcon,
  DownloadIcon,
  ExtensionsIcon,
  FilesIcon,
  GitHubMarkIcon,
  LinkedInIcon,
  MailIcon,
  RunDebugIcon,
  SearchIcon,
  SettingsIcon,
  SourceControlIcon,
} from './icons'
import { LangSwitch } from './LangSwitch'
import { SectionLink } from './SectionLink'
import { useActiveSection } from './sectionScroll'
import { useSidebar } from './SidebarState'

export type ActivityLinks = {
  github: string
  linkedin?: { label: string; href: string }
  email?: { label: string; href: string }
  cv: { label: string; href: string }
  projectCount: number
}

export type ActivityLabels = {
  /** The bar's own accessible name. */
  bar: string
  explorer: string
  search: string
  sourceControl: string
  runDebug: string
  extensions: string
  github: string
  accounts: string
  settings: string
  language: string
  switchToEn: string
  switchToVi: string
  /** Login items of the Accounts menu. */
  auth: AuthMenuLabels
}

export type ActivityPlacement = 'left' | 'top'

const itemClasses: Record<ActivityPlacement, string> = {
  left: 'group relative flex h-(--ui-activity) w-(--ui-activity) items-center justify-center text-vsc-activity-icon hover:text-white focus-visible:text-white [&>svg]:size-(--ui-activity-icon)',
  // Cursor / Orca: a compact row of rounded icon buttons on top of the sidebar.
  top: 'group relative flex size-[1.46rem] max-md:h-11 max-md:w-full items-center justify-center rounded-[6px] text-vsc-activity-icon hover:bg-vsc-hover hover:text-white focus-visible:text-white [&>svg]:size-[0.94rem] max-md:[&>svg]:size-5',
}

const tipPlacement: Record<ActivityPlacement, string> = {
  left: 'left-[calc(100%+0.2rem)]',
  top: 'top-[calc(100%+0.3rem)] left-0',
}

/** Hover/focus tooltip next to an activity-bar item (right of it, or below it in the top row). */
function Tip({ text, placement = 'left' }: { text: string; placement?: ActivityPlacement }) {
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute ${tipPlacement[placement]} z-50 rounded-[4px] border border-vsc-menu-border bg-vsc-tooltip px-[0.42rem] py-[0.15rem] font-ui text-[0.625rem] whitespace-nowrap text-vsc-tooltip-text opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 max-md:hidden`}
    >
      {text}
    </span>
  )
}

/** A small popup menu opened from an activity-bar button (Accounts, Settings). */
function MenuButton({
  label,
  icon,
  placement,
  onOpen,
  children,
}: {
  label: string
  icon: ReactNode
  placement: ActivityPlacement
  onOpen?: () => void
  children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  // The item with the focus goes away with the menu.
  const close = useCallback(() => {
    if (ref.current?.contains(document.activeElement)) buttonRef.current?.focus()
    setOpen(false)
  }, [])
  useEffect(() => {
    if (!open) return
    onOpen?.()
    const onPointer = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      close()
    }
    document.addEventListener('pointerdown', onPointer)
    // `capture`: before the phone's drawer, which would close as well.
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open, onOpen, close])
  return (
    <div ref={ref} className="relative max-md:flex-1">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`${itemClasses[placement]} ${open ? 'text-white' : ''}`}
      >
        {icon}
        {!open && <Tip text={label} placement={placement} />}
      </button>
      {open && (
        <div
          role="menu"
          aria-label={label}
          className={`absolute ${placement === 'top' ? 'top-[calc(100%+0.3rem)] right-0' : 'bottom-[0.3rem] left-[calc(100%+0.2rem)]'} z-50 min-w-[10rem] rounded-[6px] border border-vsc-menu-border bg-vsc-menu p-[0.2rem] font-ui text-(length:--ui-text) text-vsc-text shadow-[0_4px_16px_rgb(0_0_0/0.5)]`}
        >
          {/* eslint-disable-next-line react-hooks/refs -- `close` reads the refs only when an item calls it */}
          {children(close)}
        </div>
      )}
    </div>
  )
}

const menuItem =
  'flex w-full items-center gap-[0.42rem] rounded-[4px] px-[0.52rem] py-[0.25rem] whitespace-nowrap max-md:min-h-11 hover:bg-vsc-accent hover:text-vsc-accent-text [&>svg]:size-(--ui-icon)'

/**
 * Left icon strip. Top: Explorer and Search (sidebar views), Source Control (GitHub profile, badge = project count),
 * Run and Debug (home page's projects section), Extensions (its skills section): both scroll when already on the
 * home page, then a GitHub link (the README's GitHub profile, like Source Control). Bottom: Accounts and Settings menus;
 * Accounts ends with the owner login (Log in, or the account + Change password + Log out; see AccountAuth).
 */
export function ActivityBar({
  lang,
  links,
  labels,
  placement = 'left',
}: {
  lang: Lang
  links: ActivityLinks
  labels: ActivityLabels
  /** `top`: the Cursor / Orca row inside the sidebar (desktop only, shown by ide-themes.css). */
  placement?: ActivityPlacement
}) {
  const itemClass = itemClasses[placement]
  const tip = (text: string) => <Tip text={text} placement={placement} />
  const { desktopOpen, mobileOpen, view, showView } = useSidebar()
  const [authDialog, setAuthDialog] = useState<AuthDialogKind | null>(null)
  const closeAuthDialog = useCallback(() => setAuthDialog(null), [])
  const inView = useActiveSection()
  const shown = (v: typeof view) => view === v && (mobileOpen || desktopOpen)
  // The sidebar has separate desktop and mobile open states; the mark follows whichever applies.
  const mark = (v: typeof view) =>
    view === v && placement === 'left' ? (
      <span
        aria-hidden
        className={`ide-activity-mark absolute inset-y-[0.42rem] left-0 w-0.5 bg-white ${desktopOpen ? 'md:block' : 'md:hidden'} ${mobileOpen ? 'block' : 'hidden'}`}
      />
    ) : null

  return (
    <nav
      aria-label={labels.bar}
      className={
        placement === 'top'
          ? 'ide-top-only relative z-40 h-[1.98rem] max-md:h-11 shrink-0 items-center justify-between border-b border-vsc-border px-[0.31rem] print:hidden'
          : 'ide-left-only relative z-40 flex w-(--ui-activity) shrink-0 flex-col justify-between border-r border-vsc-border bg-vsc-activitybar print:hidden'
      }
    >
      <div className={placement === 'top' ? 'flex items-center gap-[0.1rem] max-md:flex-[6] max-md:gap-0' : 'flex flex-col'}>
        <button
          type="button"
          onClick={() => showView('explorer')}
          aria-label={labels.explorer}
          aria-controls="explorer"
          aria-pressed={shown('explorer')}
          className={`${itemClass} ${view === 'explorer' ? 'text-white' : ''}`}
        >
          {mark('explorer')}
          <FilesIcon />
          {tip(labels.explorer)}
        </button>
        <button
          type="button"
          onClick={() => showView('search')}
          aria-label={labels.search}
          aria-controls="explorer"
          aria-pressed={shown('search')}
          className={`${itemClass} ${view === 'search' ? 'text-white' : ''}`}
        >
          {mark('search')}
          <SearchIcon />
          {tip(labels.search)}
        </button>
        <a href={links.github} target="_blank" rel="noopener noreferrer" aria-label={labels.sourceControl} className={itemClass}>
          <SourceControlIcon />
          {links.projectCount > 0 && (
            <span
              aria-hidden
              className={`absolute ${placement === 'top' ? '-right-[0.1rem] -bottom-[0.1rem] max-md:right-0 max-md:bottom-1' : 'right-[0.42rem] bottom-[0.5rem]'} flex h-[0.83rem] min-w-[0.83rem] items-center justify-center rounded-full bg-vsc-accent px-[0.2rem] text-[0.52rem] max-md:h-4 max-md:text-[0.6875rem] leading-none text-vsc-accent-text`}
            >
              {links.projectCount}
            </span>
          )}
          {tip(labels.sourceControl)}
        </a>
        <SectionLink
          lang={lang}
          section="projects"
          aria-label={labels.runDebug}
          aria-current={inView === 'projects' ? 'location' : undefined}
          className={itemClass}
        >
          <RunDebugIcon />
          {tip(labels.runDebug)}
        </SectionLink>
        <SectionLink
          lang={lang}
          section="skills"
          aria-label={labels.extensions}
          aria-current={inView === 'skills' ? 'location' : undefined}
          className={itemClass}
        >
          <ExtensionsIcon />
          {tip(labels.extensions)}
        </SectionLink>
        <a href={links.github} target="_blank" rel="noopener noreferrer" aria-label={labels.github} className={itemClass}>
          <GitHubMarkIcon />
          {tip(labels.github)}
        </a>
      </div>
      <div className={placement === 'top' ? 'flex items-center gap-[0.1rem] max-md:flex-[2] max-md:gap-0' : 'flex flex-col'}>
        <MenuButton label={labels.accounts} icon={<AccountIcon />} placement={placement} onOpen={preloadAuthDialog}>
          {(close) => (
            <>
              {links.linkedin && (
                <a role="menuitem" href={links.linkedin.href} target="_blank" rel="noopener noreferrer" onClick={close} className={menuItem}>
                  <LinkedInIcon />
                  {links.linkedin.label}
                </a>
              )}
              {links.email && (
                <a role="menuitem" href={links.email.href} onClick={close} className={menuItem}>
                  <MailIcon />
                  {links.email.label}
                </a>
              )}
              <a role="menuitem" href={links.cv.href} download onClick={close} className={menuItem}>
                <DownloadIcon />
                {links.cv.label}
              </a>
              <AccountAuthItems labels={labels.auth} itemClass={menuItem} close={close} openDialog={setAuthDialog} />
            </>
          )}
        </MenuButton>
        <MenuButton label={labels.settings} icon={<SettingsIcon />} placement={placement}>
          {(close) => (
            <div role="none" className="flex items-center justify-between gap-3 px-[0.52rem] py-[0.2rem]">
              <span className="text-(length:--ui-text-sm) text-vsc-muted uppercase">{labels.language}</span>
              <LangSwitch lang={lang} switchToEn={labels.switchToEn} switchToVi={labels.switchToVi} onNavigate={close} />
            </div>
          )}
        </MenuButton>
      </div>
      <AuthDialogHost lang={lang} kind={authDialog} onClose={closeAuthDialog} />
    </nav>
  )
}
