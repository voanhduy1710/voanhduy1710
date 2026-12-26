'use client'

import { createContext, useContext, useLayoutEffect, useSyncExternalStore, type ReactNode } from 'react'
import { isEmbedded } from '@/lib/desk/embed'
import { IDE_PROFILES, IDE_STORAGE_KEY, parseIde, type IdeId, type IdeProfile } from '@/lib/ide'

type IdeState = { ide: IdeId; profile: IdeProfile; setIde: (id: IdeId) => void }

const IdeContext = createContext<IdeState | null>(null)

/** The choice made in this visit: outlives a layout remount (language switch), also when localStorage is blocked. */
let chosen: IdeId | undefined
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function currentIde(): IdeId {
  if (chosen) return chosen
  // The desk's monitor shows VS Code in the overview, so that is what opens there.
  if (isEmbedded()) return 'vscode'
  try {
    return parseIde(window.localStorage.getItem(IDE_STORAGE_KEY))
  } catch {
    return 'vscode'
  }
}

function setIde(id: IdeId) {
  chosen = id
  try {
    if (!isEmbedded()) window.localStorage.setItem(IDE_STORAGE_KEY, id)
  } catch {
    // Private mode: the choice lasts for this visit only.
  }
  listeners.forEach((listener) => listener())
}

export function useIde(): IdeState {
  const state = useContext(IdeContext)
  if (!state) throw new Error('useIde must be used inside <IdeProvider>')
  return state
}

export function IdeProvider({ children }: { children: ReactNode }) {
  // The server renders VS Code; the stored choice arrives with hydration (colours are already set by IdeBoot).
  const ide = useSyncExternalStore(subscribe, currentIde, (): IdeId => 'vscode')

  useLayoutEffect(() => {
    // While hydrating, `ide` is still the server's VS Code: writing it would undo IdeBoot for a frame.
    if (ide === currentIde()) document.documentElement.dataset.ide = ide
  }, [ide])

  return <IdeContext.Provider value={{ ide, profile: IDE_PROFILES[ide], setIde }}>{children}</IdeContext.Provider>
}
