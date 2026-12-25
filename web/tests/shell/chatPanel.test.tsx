// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChatPanel, ClaudeButton } from '@/components/shell/ChatPanel'
import { ChatProvider } from '@/components/shell/ChatState'
import { ui } from '@/lib/i18n/ui'

const t = ui('en')

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
beforeEach(() => {
  // jsdom has no layout: scrolling the log is a no-op.
  Element.prototype.scrollTo = () => {}
})

function setup() {
  render(
    <ChatProvider>
      <ClaudeButton label={t.chatOpen} />
      <ChatPanel lang="en" />
    </ChatProvider>,
  )
  fireEvent.click(screen.getByRole('button', { name: t.chatOpen }))
  return screen.getByRole('textbox', { name: t.chatMessage }) as HTMLInputElement
}

/** A text body the test feeds piece by piece; `fail()` errors it part-way. */
function controlledBody() {
  let ctrl!: ReadableStreamDefaultController<Uint8Array>
  const enc = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({ start: (c) => void (ctrl = c) })
  return {
    stream,
    push: (s: string) => ctrl.enqueue(enc.encode(s)),
    end: () => ctrl.close(),
    fail: () => ctrl.error(new Error('reset')),
  }
}

function stubFetch(make: () => Response) {
  const spy = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    void input
    void init
    return make()
  })
  vi.stubGlobal('fetch', spy)
  return spy
}

const type = (input: HTMLInputElement, text: string) => fireEvent.change(input, { target: { value: text } })
const enter = (input: HTMLInputElement, init: KeyboardEventInit = {}) => fireEvent.keyDown(input, { key: 'Enter', ...init })

describe('Claude chat panel', () => {
  it('the button toggles the panel', () => {
    render(
      <ChatProvider>
        <ClaudeButton label={t.chatOpen} />
        <ChatPanel lang="en" />
      </ChatProvider>,
    )
    const button = screen.getByRole('button', { name: t.chatOpen })
    expect(screen.queryByRole('complementary', { name: t.chatTitle })).toBeNull()
    fireEvent.click(button)
    expect(button.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('complementary', { name: t.chatTitle })).toBeTruthy()
    expect(screen.getByText(t.chatGreeting)).toBeTruthy()
    fireEvent.click(button)
    expect(screen.queryByRole('complementary', { name: t.chatTitle })).toBeNull()
  })

  it('sends "hi", shows it, then the streamed reply; a second Enter while streaming sends nothing', async () => {
    const body = controlledBody()
    const spy = stubFetch(() => new Response(body.stream, { status: 200, headers: { 'content-type': 'text/plain' } }))
    const input = setup()
    type(input, 'hi')
    enter(input)
    expect(screen.getByText('hi')).toBeTruthy()
    expect(input.value).toBe('')
    await act(async () => body.push('Hello '))
    await waitFor(() => expect(screen.getByText('Hello')).toBeTruthy())
    type(input, 'again')
    enter(input)
    enter(input)
    expect(spy).toHaveBeenCalledTimes(1)
    await act(async () => {
      body.push('there.')
      body.end()
    })
    await waitFor(() => expect(screen.getByText('Hello there.')).toBeTruthy())
    const [url, init] = spy.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/chat')
    expect(JSON.parse(String(init.body))).toEqual({ lang: 'en', turns: [{ role: 'user', text: 'hi' }] })
  })

  it('Enter that confirms an IME composition sends nothing', () => {
    const spy = stubFetch(() => new Response('ok'))
    const input = setup()
    type(input, 'xin chào')
    enter(input, { isComposing: true })
    enter(input, { keyCode: 229 })
    expect(spy).not.toHaveBeenCalled()
    expect(input.value).toBe('xin chào')
  })

  it('503 shows "not available" and keeps the typed text', async () => {
    stubFetch(() => Response.json({ error: 'not_configured' }, { status: 503 }))
    const input = setup()
    type(input, 'hi there')
    enter(input)
    await waitFor(() => expect(screen.getByText(t.chatUnavailable)).toBeTruthy())
    expect(input.value).toBe('hi there')
    expect(screen.queryByText('hi there', { selector: '[data-role="user"]' })).toBeNull()
  })

  it('a reply that fails part-way keeps the partial text and shows the error', async () => {
    const body = controlledBody()
    stubFetch(() => new Response(body.stream, { status: 200 }))
    const input = setup()
    type(input, 'hi')
    enter(input)
    await act(async () => body.push('Partial answer'))
    await waitFor(() => expect(screen.getByText('Partial answer')).toBeTruthy())
    await act(async () => body.fail())
    await waitFor(() => expect(screen.getByText(t.chatError)).toBeTruthy())
    expect(screen.getByText('Partial answer')).toBeTruthy()
  })

  it('closing the panel frees it even when the question never got out; so does the time limit', async () => {
    vi.useFakeTimers()
    try {
      vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
      const input = setup()
      type(input, 'hi')
      enter(input)
      const send = () => screen.getByRole('button', { name: t.chatSend }) as HTMLButtonElement
      expect(send().disabled).toBe(true)
      fireEvent.click(screen.getByRole('button', { name: t.chatClose }))
      await act(async () => vi.advanceTimersByTimeAsync(0))
      fireEvent.click(screen.getByRole('button', { name: t.chatOpen }))
      expect(send().disabled).toBe(false)
      expect(input.value).toBe('hi')
      expect(screen.queryByText(t.chatError)).toBeNull()
      enter(input)
      await act(async () => vi.advanceTimersByTimeAsync(35_000))
      expect(screen.getByText(t.chatError)).toBeTruthy()
      expect(send().disabled).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('a suggestion chip asks its question', async () => {
    const spy = stubFetch(() => new Response('Yes.'))
    setup()
    fireEvent.click(screen.getByRole('button', { name: t.chatSuggest3 }))
    await waitFor(() => expect(screen.getByText('Yes.')).toBeTruthy())
    expect(JSON.parse(String((spy.mock.calls[0] as [string, RequestInit])[1].body)).turns).toEqual([{ role: 'user', text: t.chatSuggest3 }])
  })
})

describe('ChatGPT button', () => {
  it('opens the panel as ChatGPT, switches to Claude, and closes on a second click', async () => {
    const { AssistantButton } = await import('@/components/shell/ChatPanel')
    render(
      <ChatProvider>
        <AssistantButton assistant="claude" label={t.chatOpen} />
        <AssistantButton assistant="chatgpt" label={t.chatOpenGpt} />
        <ChatPanel lang="en" />
      </ChatProvider>,
    )
    const gpt = screen.getByRole('button', { name: t.chatOpenGpt })
    fireEvent.click(gpt)
    expect(screen.getByRole('complementary', { name: 'ChatGPT' })).toBeTruthy()
    expect(gpt.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: t.chatOpen }))
    expect(screen.getByRole('complementary', { name: 'Claude' })).toBeTruthy()
    expect(gpt.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: t.chatOpen }))
    expect(screen.queryByRole('complementary')).toBeNull()
  })
})
