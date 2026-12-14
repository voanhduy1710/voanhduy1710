'use client'

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

type ChatState = { open: boolean; toggle: () => void; close: () => void }

const ChatContext = createContext<ChatState | null>(null)

/** Whether the Claude chat panel is open (the tab strip's Claude button and the title bar's secondary-sidebar toggle). */
export function useChat(): ChatState {
  const state = useContext(ChatContext)
  if (!state) throw new Error('useChat must be used inside <ChatProvider>')
  return state
}

export function ChatProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const toggle = useCallback(() => setOpen((o) => !o), [])
  const close = useCallback(() => setOpen(false), [])
  const value = useMemo(() => ({ open, toggle, close }), [open, toggle, close])
  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>
}
