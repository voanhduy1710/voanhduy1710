'use client'

import Image from 'next/image'
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import type { Lang } from '@/lib/content/types'
import { ui } from '@/lib/i18n/ui'
import { useChat, type Assistant } from './ChatState'
import { CloseIcon } from './icons'

type Message = { id: number; role: 'user' | 'model'; text: string }

/** What the server accepts (lib/chat.ts CHAT_LIMITS): at most 10 turns of at most 1000 characters. */
const MAX_TURNS = 10
const MAX_CHARS = 1000

/** The turns to send: the latest ones, starting with a visitor turn, each cut to the server's limit. */
function turnsFor(messages: Message[]) {
  const recent = messages.filter((m) => m.text.trim() !== '').slice(-MAX_TURNS)
  while (recent.length > 0 && recent[0].role !== 'user') recent.shift()
  return recent.map((m) => ({ role: m.role, text: [...m.text].slice(0, MAX_CHARS).join('') }))
}

/** How each assistant looks: logo, name and the send button's colour. */
const LOOK: Record<Assistant, { logo: string; name: string; send: string }> = {
  claude: { logo: '/logos/ide/claude.svg', name: 'Claude', send: 'bg-[#d97757] text-[#1a1a1a] hover:bg-[#e08a6d]' },
  chatgpt: { logo: '/logos/ide/chatgpt.svg', name: 'ChatGPT', send: 'bg-white text-[#1a1a1a] hover:bg-[#d9d9d9]' },
}

/** An assistant button among the editor actions in the tab strip (phones too), like the Claude and ChatGPT extensions. */
export function AssistantButton({ assistant, label }: { assistant: Assistant; label: string }) {
  const chat = useChat()
  const active = chat.open && chat.assistant === assistant
  return (
    <button
      type="button"
      onClick={() => chat.toggle(assistant)}
      aria-label={label}
      title={label}
      aria-pressed={active}
      aria-controls="claude-chat"
      className={`flex size-[1.35rem] shrink-0 items-center justify-center rounded-[5px] hover:bg-vsc-hover ${active ? 'bg-vsc-selection' : ''}`}
    >
      <Image src={LOOK[assistant].logo} alt="" width={18} height={18} unoptimized className="size-[0.94rem] object-contain" />
    </button>
  )
}

export const ClaudeButton = ({ label }: { label: string }) => <AssistantButton assistant="claude" label={label} />

/**
 * The chat panel on the right of the editor (full width on phones). Questions go to `POST /api/chat`, answered by
 * Gemini from the site's own content and streamed in as plain text. The conversation lives in memory only; closing
 * the panel stops a reply that is still coming.
 */
export function ChatPanel({ lang }: { lang: Lang }) {
  const t = ui(lang)
  const { open, close, assistant } = useChat()
  const look = LOOK[assistant]
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  // A ref, not only state: two Enters in one tick must not both start a request.
  const busyRef = useRef(false)
  const abortRef = useRef<AbortController | null>(null)
  const nextId = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const logRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) inputRef.current?.focus()
    else abortRef.current?.abort()
  }, [open])

  useEffect(() => () => abortRef.current?.abort(), [])

  useEffect(() => {
    const log = logRef.current
    log?.scrollTo({ top: log.scrollHeight })
  }, [messages, notice])

  async function send(raw: string) {
    const text = raw.trim()
    if (busyRef.current || text === '') return
    busyRef.current = true
    setBusy(true)
    setNotice(null)
    const user: Message = { id: nextId.current++, role: 'user', text }
    const turns = turnsFor([...messages, user])
    setMessages((m) => [...m, user])
    setInput('')
    const controller = new AbortController()
    abortRef.current = controller

    const fail = (message: string | null) => {
      // Nothing was answered: take the question back into the input so it can be sent again.
      setMessages((m) => m.filter((x) => x.id !== user.id))
      setInput((current) => current || text)
      setNotice(message)
    }

    try {
      let res: Response
      try {
        res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lang, turns }),
          signal: controller.signal,
        })
      } catch {
        fail(controller.signal.aborted ? null : t.chatError)
        return
      }
      if (!res.ok || !res.body) {
        fail(res.status === 503 ? t.chatUnavailable : res.status === 429 ? t.chatRateLimited : t.chatError)
        return
      }

      const reply: Message = { id: nextId.current++, role: 'model', text: '' }
      setMessages((m) => [...m, reply])
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let received = ''
      try {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          received += decoder.decode(value, { stream: true })
          const now = received
          setMessages((m) => m.map((x) => (x.id === reply.id ? { ...x, text: now } : x)))
        }
      } catch {
        // Closing the panel aborts on purpose: keep what arrived, no error.
        if (!controller.signal.aborted) setNotice(t.chatError)
        if (received === '') setMessages((m) => m.filter((x) => x.id !== reply.id))
      }
    } finally {
      busyRef.current = false
      setBusy(false)
      if (abortRef.current === controller) abortRef.current = null
    }
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || e.shiftKey) return
    // An Enter that confirms a word in an IME (Vietnamese Telex, etc.) is not a send.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    e.preventDefault()
    void send(input)
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    void send(input)
  }

  const waiting = busy && messages[messages.length - 1]?.role === 'user'

  return (
    <aside
      id="claude-chat"
      aria-label={look.name}
      hidden={!open}
      className="absolute inset-0 z-40 flex flex-col bg-vsc-sidebar font-ui text-(length:--ui-text) text-vsc-text md:static md:z-auto md:w-[17.7rem] md:shrink-0 md:border-l md:border-vsc-border print:hidden"
    >
      <div className="flex h-(--ui-tab) shrink-0 items-center justify-between border-b border-vsc-border pr-[0.42rem] pl-[0.73rem] font-semibold text-vsc-heading">
        <span className="flex items-center gap-[0.42rem]">
          <Image src={look.logo} alt="" width={18} height={18} unoptimized className="size-[0.94rem] object-contain" />
          {look.name}
        </span>
        <button
          type="button"
          onClick={close}
          aria-label={t.chatClose}
          title={t.chatClose}
          className="flex size-[1.46rem] items-center justify-center rounded-[6px] text-vsc-icon hover:bg-vsc-hover hover:text-white"
        >
          <CloseIcon className="size-[0.52rem]" />
        </button>
      </div>
      <div ref={logRef} aria-live="polite" className="flex min-h-0 flex-1 flex-col gap-[0.52rem] overflow-y-auto p-[0.73rem]">
        <p className="max-w-[92%] self-start rounded-[9px] border border-vsc-border px-[0.57rem] py-[0.42rem] leading-normal">{t.chatGreeting}</p>
        {messages.length === 0 && (
          <div className="flex flex-col gap-[0.31rem]">
            {[t.chatSuggest1, t.chatSuggest2, t.chatSuggest3].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void send(q)}
                className="rounded-[7px] border border-vsc-border px-[0.52rem] py-[0.31rem] text-left text-vsc-muted hover:bg-vsc-hover hover:text-vsc-heading"
              >
                {q}
              </button>
            ))}
          </div>
        )}
        {messages.map((m) => (
          <p
            key={m.id}
            data-role={m.role}
            className={`max-w-[92%] rounded-[9px] px-[0.57rem] py-[0.42rem] leading-normal whitespace-pre-wrap [overflow-wrap:anywhere] ${
              m.role === 'user' ? 'self-end bg-vsc-selection text-white' : 'self-start border border-vsc-border'
            }`}
          >
            {m.text || '…'}
          </p>
        ))}
        {waiting && (
          <p aria-hidden className="self-start rounded-[9px] border border-vsc-border px-[0.57rem] py-[0.42rem] text-vsc-muted">
            …
          </p>
        )}
        {notice && (
          <p role="alert" className="self-start text-(length:--ui-text-sm) text-[#f48771]">
            {notice}
          </p>
        )}
      </div>
      <form onSubmit={onSubmit} className="flex shrink-0 gap-[0.31rem] px-[0.62rem] pt-[0.52rem] pb-[0.31rem]">
        <input
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={t.chatPlaceholder}
          aria-label={t.chatMessage}
          autoComplete="off"
          maxLength={MAX_CHARS}
          className="min-w-0 flex-1 rounded-[8px] border border-vsc-menu-border bg-vsc-editor px-[0.57rem] py-[0.42rem] text-vsc-text placeholder:text-vsc-muted focus:border-vsc-accent focus:outline-none"
        />
        <button
          type="submit"
          aria-label={t.chatSend}
          title={t.chatSend}
          disabled={busy}
          className={`flex w-[1.88rem] shrink-0 items-center justify-center rounded-[8px] ${look.send} disabled:opacity-60`}
        >
          <span aria-hidden>↑</span>
        </button>
      </form>
      <p className="shrink-0 pb-[0.47rem] text-center text-[0.573rem] text-vsc-muted">{t.chatPowered}</p>
    </aside>
  )
}
