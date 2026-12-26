import type { ReactNode } from 'react'
import type { HeaderData, Lang } from '@/lib/content/types'
import { ui } from '@/lib/i18n/ui'
import type { Nav } from '@/lib/nav'
import type { PreloadTier } from '@/lib/preload/plan'
import { ActivityBar, type ActivityLabels } from './ActivityBar'
import { activityLinks } from './activityLinks'
import { ChatPanel } from './ChatPanel'
import { ChatProvider } from './ChatState'
import { EmbedFrame, LOWER_GROUP_ID } from './EmbedFrame'
import { Explorer } from './Explorer'
import { IdeProvider } from './IdeState'
import { PreloadScheduler } from './PreloadScheduler'
import { ReadingPositionRestore } from './ReadingPositionRestore'
import { SidebarProvider } from './SidebarState'
import { SkipLink } from './SkipLink'
import { StatusBar } from './StatusBar'
import { Tabs } from './Tabs'
import { TileBackground } from './TileBackground'
import { TitleBar } from './TitleBar'

/** The VS Code-style frame around every page. Every chrome element is hidden when printing. */
export function Shell({
  lang,
  nav,
  header,
  cvHref,
  preload = [],
  children,
}: {
  lang: Lang
  nav: Nav
  header: HeaderData
  cvHref: string
  /** Background preload order (lib/preload/plan.ts). */
  preload?: PreloadTier[]
  children: ReactNode
}) {
  const t = ui(lang)
  const links = activityLinks(header, nav, cvHref, t.downloadCv)
  const activityLabels: ActivityLabels = {
    bar: t.activityBar,
    explorer: t.actExplorer,
    search: t.actSearch,
    sourceControl: t.actSourceControl,
    runDebug: t.actRunDebug,
    extensions: t.actExtensions,
    github: t.actGithub,
    accounts: t.actAccounts,
    settings: t.actSettings,
    language: t.language,
    switchToEn: t.switchToEn,
    switchToVi: t.switchToVi,
    auth: { login: t.authLogin, logout: t.authLogout, changePassword: t.authChangePassword, account: t.authAccount },
  }
  return (
    <IdeProvider>
    <SidebarProvider>
    <ChatProvider>
      <SkipLink label={t.skipToContent} />
      <div className="flex h-dvh flex-col overflow-hidden print:block print:h-auto print:overflow-visible">
        <TitleBar
          name={header.name}
          labels={{
            menuBar: t.menuBar,
            portfolio: t.portfolio,
            toggleSidebar: t.toggleSidebar,
            togglePanel: t.togglePanel,
            toggleSecondarySidebar: t.toggleSecondarySidebar,
            minimize: t.minimize,
            restore: t.restore,
            closeWindow: t.closeWindow,
            currentFile: t.ideCurrentFile,
            agentManager: t.ideAgentManager,
            run: t.ideRun,
            debug: t.ideDebug,
            view3d: t.view3d,
          }}
        />
        <div className="relative flex min-h-0 flex-1 print:block">
          <ActivityBar lang={lang} links={links} labels={activityLabels} />
          <Explorer
            lang={lang}
            nav={nav}
            rootName="voanhduy1710"
            top={<ActivityBar lang={lang} links={links} labels={activityLabels} placement="top" />}
            labels={{
              title: t.explorer,
              language: t.language,
              switchToEn: t.switchToEn,
              switchToVi: t.switchToVi,
              openEditors: t.openEditors,
              outline: t.outline,
              timeline: t.timeline,
              scripts: t.scripts,
              outlineEmpty: t.outlineEmpty,
              timelineEmpty: t.timelineEmpty,
              scriptsEmpty: t.scriptsEmpty,
              closeTab: t.closeTab,
              searchPlaceholder: t.searchPlaceholder,
              noResults: t.noResults,
              folderWorks: t.folderWorks,
              folderBi: t.folderBi,
              folderCertifications: t.folderCertifications,
              resizeExplorer: t.resizeExplorer,
              agentWorking: t.ideAgentWorking,
            }}
          />
          <div className="flex min-w-0 flex-1 flex-col bg-vsc-editor print:block print:bg-transparent">
            <Tabs
              nav={nav}
              labels={{
                openEditors: t.openEditors,
                closeTab: t.closeTab,
                openChanges: t.openChanges,
                splitEditor: t.splitEditor,
                moreActions: t.moreActions,
                chat: t.chatOpen,
                chatGpt: t.chatOpenGpt,
              }}
            />
            <div className="relative min-h-0 flex-1 print:block">
              <TileBackground />
              <main id="editor" tabIndex={-1} className="relative outline-none h-full overflow-auto print:h-auto print:overflow-visible">
                {children}
              </main>
              <ReadingPositionRestore />
            </div>
            <div id={LOWER_GROUP_ID} className="contents print:hidden" />
          </div>
          <ChatPanel lang={lang} />
        </div>
        <EmbedFrame />
        <PreloadScheduler tiers={preload} />
        <StatusBar nav={nav} labels={{ spaces: t.spaces, noProblems: t.noProblems, goLive: t.goLive, agentWorking: t.ideAgentWorking }} />
      </div>
    </ChatProvider>
    </SidebarProvider>
    </IdeProvider>
  )
}
