// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ContactForm, type ContactFormLabels } from '@/components/home/ContactForm'

const labels: ContactFormLabels = {
  title: 'Send a message',
  name: 'Name',
  email: 'Email',
  phone: 'Phone number',
  reachHint: 'Either is enough',
  noContact: 'Leave one of the two',
  badEmail: 'Bad address',
  badPhone: 'Bad number',
  company: 'Company',
  message: 'Message',
  optional: 'optional',
  namePlaceholder: '',
  emailPlaceholder: '',
  phonePlaceholder: '',
  companyPlaceholder: '',
  messagePlaceholder: '',
  send: 'Send',
  sending: 'Sending',
  sent: 'Sent',
  testMode: 'Nothing was sent',
  error: 'Error',
  invalid: 'Invalid',
  tooFast: 'Too fast',
  rateLimited: 'Rate limited',
  fallback: 'Fallback',
  orEmail: 'Or email',
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function answer(status: number, body: unknown) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function fillAndSend({ email = 'jane@example.com', phone = '' } = {}) {
  fireEvent.change(screen.getByLabelText(/Name/), { target: { value: 'Jane' } })
  fireEvent.change(screen.getByLabelText(/Email/), { target: { value: email } })
  fireEvent.change(screen.getByLabelText(/Phone/), { target: { value: phone } })
  fireEvent.change(screen.getByLabelText(/Message/), { target: { value: 'Hello there, a role for you.' } })
  fireEvent.submit(screen.getByRole('button', { name: 'Send' }).closest('form')!)
}

describe('ContactForm', () => {
  it('sends how long the form was open (monotonic clock), not an absolute time', async () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1_000)
    // A wildly wrong wall clock must not matter.
    vi.spyOn(Date, 'now').mockReturnValue(0)
    const fetchMock = answer(200, { ok: true })
    render(<ContactForm lang="en" labels={labels} />)
    now.mockReturnValue(9_400.6)
    fillAndSend()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    const body = JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body))
    expect(body.elapsedMs).toBe(8_401)
    expect(body).not.toHaveProperty('startedAt')
    expect(await screen.findByText('Sent')).toBeTruthy()
  })

  it('a request that never gets an answer ends with the error and the email address; the text stays', async () => {
    vi.useFakeTimers()
    try {
      // Like the bot check when its script gives no answer: nothing is sent and the stop signal is ignored.
      vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
      render(<ContactForm lang="en" labels={labels} email="owner@example.com" />)
      fillAndSend()
      expect(screen.getByRole('button', { name: 'Sending' }).hasAttribute('disabled')).toBe(true)
      await act(async () => vi.advanceTimersByTimeAsync(30_000))
      expect(screen.getByRole('button', { name: 'Send' }).hasAttribute('disabled')).toBe(false)
      expect(screen.getByRole('status').textContent).toContain('Error')
      expect(screen.getByRole('link', { name: 'owner@example.com' })).toBeTruthy()
      expect((screen.getByLabelText(/Message/) as HTMLTextAreaElement).value).toBe('Hello there, a role for you.')
    } finally {
      vi.useRealTimers()
    }
  })

  it('a `too_fast` answer still shows the wait message', async () => {
    answer(400, { error: 'too_fast' })
    render(<ContactForm lang="en" labels={labels} />)
    fillAndSend()
    expect(await screen.findByText('Too fast')).toBeTruthy()
  })

  const sentBody = (m: ReturnType<typeof answer>) => JSON.parse(String((m.mock.calls[0] as unknown as [string, RequestInit])[1].body))
  const describedText = (el: HTMLElement) => el.getAttribute('aria-describedby')!.split(' ').map((id) => document.getElementById(id)?.textContent)

  it('phone field: tel type, keyboard and autofill; neither of the two is marked required', () => {
    render(<ContactForm lang="en" labels={labels} />)
    const phone = screen.getByLabelText('Phone number') as HTMLInputElement
    expect([phone.type, phone.inputMode, phone.getAttribute('autocomplete')]).toEqual(['tel', 'tel', 'tel'])
    for (const el of [phone, screen.getByLabelText('Email') as HTMLInputElement]) {
      expect(el.required).toBe(false)
      expect(describedText(el)).toEqual(['Either is enough'])
    }
  })

  it('phone only: sends the tidied number, then empties every field', async () => {
    const fetchMock = answer(200, { ok: true })
    render(<ContactForm lang="en" labels={labels} />)
    fillAndSend({ email: '', phone: ' (+84) 912-345.678 ' })
    expect(await screen.findByText('Sent')).toBeTruthy()
    expect(sentBody(fetchMock)).toMatchObject({ email: '', phone: '+84912345678' })
    expect((screen.getByLabelText('Phone number') as HTMLInputElement).value).toBe('')
  })

  it('neither: one message, linked to both fields, focus on the email, nothing sent; typing a number clears it', () => {
    const fetchMock = answer(200, { ok: true })
    render(<ContactForm lang="en" labels={labels} />)
    fillAndSend({ email: ' ', phone: '' })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(screen.getAllByText('Leave one of the two')).toHaveLength(1)
    const [email, phone] = [screen.getByLabelText('Email'), screen.getByLabelText('Phone number')]
    expect(document.activeElement).toBe(email)
    for (const el of [email, phone]) {
      expect(el.getAttribute('aria-invalid')).toBe('true')
      expect(describedText(el)).toContain('Leave one of the two')
    }
    fireEvent.change(phone, { target: { value: '0' } })
    expect(screen.queryByText('Leave one of the two')).toBeNull()
  })

  it('an invalid filled field has its own message even when the other is fine', () => {
    const fetchMock = answer(200, { ok: true })
    render(<ContactForm lang="en" labels={labels} />)
    fillAndSend({ phone: '123' })
    expect(document.activeElement).toBe(screen.getByLabelText('Phone number'))
    expect(describedText(screen.getByLabelText('Phone number'))).toContain('Bad number')
    expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBeNull()
    fillAndSend({ email: 'jane@nowhere', phone: '0912345678' })
    expect(screen.getByText('Bad address')).toBeTruthy()
    expect(screen.queryByText('Bad number')).toBeNull()
    fillAndSend({ email: 'jane@nowhere', phone: '123' })
    expect(screen.getByText('Bad address')).toBeTruthy()
    expect(screen.getByText('Bad number')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByLabelText('Email'))
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('a `bad_phone` answer from the server shows at the phone field', async () => {
    answer(400, { error: 'bad_phone' })
    render(<ContactForm lang="en" labels={labels} />)
    fillAndSend()
    expect(await screen.findByText('Bad number')).toBeTruthy()
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(false)
  })

  it('name and message are still required', () => {
    const fetchMock = answer(200, { ok: true })
    render(<ContactForm lang="en" labels={labels} />)
    fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: '0912345678' } })
    fireEvent.submit(screen.getByRole('button').closest('form')!)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('a failed send keeps what was typed; a test copy says that nothing was sent', async () => {
    answer(502, { error: 'send_failed' })
    render(<ContactForm lang="en" labels={labels} />)
    fillAndSend({ email: '', phone: '0912 345 678' })
    expect(await screen.findByText('Error')).toBeTruthy()
    expect((screen.getByLabelText('Phone number') as HTMLInputElement).value).toBe('0912 345 678')
    answer(200, { ok: true, test: true })
    fillAndSend()
    expect(await screen.findByText('Nothing was sent')).toBeTruthy()
  })
})

describe('the second form, on the 3D desk', () => {
  const type = () => fireEvent.input(screen.getByLabelText(/Message/), { target: { value: 'Half a message' } })
  const typed = () => (screen.getByLabelText(/Message/) as HTMLTextAreaElement).value
  afterEach(() => sessionStorage.clear())

  it('keeps what was typed until it is sent, and has names of its own', async () => {
    const desk = () => render(<ContactForm lang="en" labels={labels} id="desk-contact" keepDraft />)
    desk()
    expect(document.getElementById('desk-contact-message')).toBe(screen.getByLabelText(/Message/))
    expect(document.querySelector('[id^="contact-"]')).toBeNull()
    type()
    cleanup() // the panel was closed
    desk()
    expect(typed()).toBe('Half a message')
    answer(200, { ok: true })
    fillAndSend()
    expect(await screen.findByText('Sent')).toBeTruthy()
    expect([typed(), sessionStorage.length]).toEqual(['', 0])
  })

  it('the form of the 2D page stores nothing and reads nothing', () => {
    render(<ContactForm lang="en" labels={labels} />)
    type()
    expect(sessionStorage.length).toBe(0)
    sessionStorage.setItem('contact-draft', '{"message":"from the desk"}')
    cleanup()
    render(<ContactForm lang="en" labels={labels} />)
    expect([typed(), screen.getByLabelText(/Message/).id]).toEqual(['', 'contact-message'])
  })
})
