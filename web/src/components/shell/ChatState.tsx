'use client'

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

/** Which assistant the chat panel is dressed as. Both answer through the same `/api/chat`. */
export type Assistant = 'claude' | 'chatgpt'

type ChatState = {
  open: boolean
  assistant: Assistant
  /** With an assistant: opens it, or closes the panel when it is already the one showing. Without: opens or closes. */
  toggle: (assistant?: Assistant) => void
  close: () => void
}

const ChatContext = createContext<ChatState | null>(null)

/** Whether the chat panel is open, and as which assistant (the tab strip's buttons and the title bar's secondary-sidebar toggle). */
export function useChat(): ChatState {
  const state = useContext(ChatContext)
  if (!state) throw new Error('useChat must be used inside <ChatProvider>')
  return state
}

export function ChatProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [assistant, setAssistant] = useState<Assistant>('claude')
  const toggle = useCallback(
    (which?: Assistant) => {
      if (!which || which === assistant) setOpen((o) => !o)
      else {
        setAssistant(which)
        setOpen(true)
      }
    },
    [assistant],
  )
  const close = useCallback(() => setOpen(false), [])
  const value = useMemo(() => ({ open, assistant, toggle, close }), [open, assistant, toggle, close])
  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>
}
