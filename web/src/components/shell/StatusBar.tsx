'use client'

import { usePathname } from 'next/navigation'
import { findNavPage, PROFILE_URL, type Nav } from '@/lib/nav'
import { fileTypeOf } from './fileTypes'
import { BellIcon, BranchIcon, ErrorIcon, GoLiveIcon, RemoteIcon, SyncIcon, WarningIcon } from './icons'
import { useIde } from './IdeState'

export type StatusBarLabels = { spaces: string; noProblems: string; goLive: string; agentWorking: string }

const item = 'flex h-full items-center gap-[0.26rem] px-[0.42rem] hover:bg-vsc-hover hover:text-white'
const icon = 'size-[0.73rem] shrink-0'

/**
 * Status bar. VS Code: remote button, branch `main*` (links to the GitHub profile), sync, problems; indentation,
 * encoding, line endings, the current page's language mode, Go Live, bell. The other looks swap the decorative items
 * for their own (Cursor Tab, Antigravity settings, PyCharm's breadcrumb and interpreter, Orca's agent and ports);
 * the branch link stays wherever the look has a branch.
 */
export function StatusBar({ nav, labels }: { nav: Nav; labels: StatusBarLabels }) {
  const page = findNavPage(nav, usePathname())
  const { ide } = useIde()
  const type = page ? fileTypeOf(page.fileName) : undefined
  const languageMode = type && (
    <span className={`${item} max-sm:hidden`}>
      {type.braces && ide === 'vscode' && <span>{'{ }'}</span>}
      {type.languageMode}
    </span>
  )
  const branch = (
    <a href={PROFILE_URL} target="_blank" rel="noopener noreferrer" className={item}>
      <BranchIcon className={icon} />
      main*
    </a>
  )
  const problems = (
    <span data-deco title={labels.noProblems} className={`${item} max-sm:hidden`}>
      <span className="sr-only">{labels.noProblems}</span>
      <ErrorIcon className={icon} />
      <span aria-hidden>0</span>
      <WarningIcon className={`${icon} ml-[0.2rem]`} />
      <span aria-hidden>0</span>
    </span>
  )
  const text = (value: string, hide = 'max-lg:hidden') => <span className={`${item} ${hide}`}>{value}</span>
  const bell = (
    <span className={`${item} pr-[0.52rem]`}>
      <BellIcon className={icon} />
    </span>
  )

  let left
  let right
  switch (ide) {
    case 'pycharm':
      left = (
        <span className={`${item} pl-[0.62rem]`}>
          voanhduy1710
          {page && (
            <>
              <span aria-hidden className="px-[0.2rem]">›</span>
              {page.fileName}
            </>
          )}
        </span>
      )
      right = (
        <>
          {text('1:1')}
          {text('CRLF')}
          {text('UTF-8')}
          {text('4 spaces')}
          {text('Python 3.13', 'max-sm:hidden')}
          {bell}
        </>
      )
      break
    case 'orca':
      left = (
        <span className={`${item} pl-[0.62rem]`}>
          <span aria-hidden className="size-[0.36rem] rounded-full bg-[#4ade80]" />
          {labels.agentWorking}
        </span>
      )
      right = (
        <>
          {text('main')}
          {text('Claude', 'max-sm:hidden')}
          {text('Ports: 3000', 'max-sm:hidden')}
        </>
      )
      break
    case 'cursor':
      left = (
        <>
          {branch}
          {problems}
        </>
      )
      right = (
        <>
          {text('Cursor Tab', 'max-sm:hidden')}
          {text(labels.spaces)}
          {text('UTF-8')}
          {languageMode}
          {bell}
        </>
      )
      break
    default:
      left = (
        <>
          {branch}
          <span aria-hidden data-deco className={`${item} max-sm:hidden`}>
            <SyncIcon className={icon} />
          </span>
          {problems}
        </>
      )
      right =
        ide === 'antigravity' ? (
          <>
            {text(labels.spaces)}
            {text('UTF-8')}
            {languageMode}
            {text('Antigravity - Settings', 'max-sm:hidden')}
            {bell}
          </>
        ) : (
          <>
            {text(labels.spaces)}
            {text('UTF-8')}
            {text('CRLF')}
            {languageMode}
            <span className={`${item} max-sm:hidden`}>
              <GoLiveIcon className={icon} />
              {labels.goLive}
            </span>
            {bell}
          </>
        )
  }

  return (
    <footer className="flex h-(--ui-statusbar) max-md:hidden shrink-0 items-center justify-between border-t border-vsc-border bg-vsc-statusbar font-ui text-(length:--ui-text-status) text-vsc-status-text select-none print:hidden">
      <div className="flex h-full min-w-0 items-center">
        <span aria-hidden data-deco className="ide-remote flex h-full items-center bg-vsc-accent px-[0.52rem] text-vsc-accent-text hover:bg-vsc-remote-hover">
          <RemoteIcon className={icon} />
        </span>
        {left}
      </div>
      <div aria-hidden data-deco className="flex h-full items-center">
        {right}
      </div>
    </footer>
  )
}
