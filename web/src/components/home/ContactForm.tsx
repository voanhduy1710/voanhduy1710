'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { CONTACT_LIMITS, reachErrors, tidyPhone, type ReachError } from '@/lib/contact'
import { withTimeLimit } from '@/lib/timeLimit'

export type ContactFormLabels = {
  title: string
  name: string
  email: string
  phone: string
  /** Says that either an email or a phone number is enough. */
  reachHint: string
  noContact: string
  badEmail: string
  badPhone: string
  company: string
  message: string
  optional: string
  namePlaceholder: string
  emailPlaceholder: string
  phonePlaceholder: string
  companyPlaceholder: string
  messagePlaceholder: string
  send: string
  sending: string
  sent: string
  /** Shown instead of `sent` by a local test copy that sends nothing (CONTACT_TEST_MODE). */
  testMode: string
  error: string
  invalid: string
  tooFast: string
  rateLimited: string
  fallback: string
  orEmail: string
}

type Status = 'idle' | 'sending' | 'sent' | 'testMode' | 'error' | 'invalid' | 'tooFast' | 'rateLimited' | 'fallback'

/** Longer than the server's own limits together (bot check 5 s, email 8 s, database 8 s). After it the visitor sees the email address. */
const SEND_LIMIT_MS = 30_000

const field =
  'w-full rounded border border-vsc-border bg-vsc-sidebar/80 px-3 py-2 text-base text-vsc-heading md:text-sm placeholder:text-vsc-muted focus:border-vsc-accent focus:outline-none'
// 16 px on phones: below that an iPhone zooms into the page when a field is tapped.
const label = 'mb-1.5 block text-sm text-vsc-heading'
const fieldError = 'mt-1.5 text-sm text-[#f48771]'

const REACH_ERRORS: readonly unknown[] = ['no_contact', 'bad_email', 'bad_phone'] satisfies ReachError[]
const isReachError = (error: unknown): error is ReachError => REACH_ERRORS.includes(error)

const DRAFT_KEY = 'contact-draft'
const DRAFT_FIELDS = ['name', 'email', 'phone', 'company', 'message'] as const

function saveDraft(form: HTMLFormElement | null) {
  try {
    if (!form) return sessionStorage.removeItem(DRAFT_KEY)
    const data = new FormData(form)
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(Object.fromEntries(DRAFT_FIELDS.map((k) => [k, String(data.get(k) ?? '')]))))
  } catch {} // storage blocked: the form works without a draft
}

function restoreDraft(form: HTMLFormElement) {
  try {
    const draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? '{}') as Record<string, unknown> | null
    for (const k of DRAFT_FIELDS) {
      const el = form.elements.namedItem(k)
      const value = draft?.[k]
      if ((el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && typeof value === 'string') el.value = value
    }
  } catch {}
}

/** Maps the route's answer to what the form shows. */
function statusOf(res: Response, error: unknown, test: unknown): Status {
  if (res.ok) return test === true ? 'testMode' : 'sent'
  if (res.status === 503) return 'fallback'
  if (res.status === 429) return 'rateLimited'
  if (res.status === 400) return error === 'too_fast' ? 'tooFast' : 'invalid'
  return 'error'
}

/**
 * Contact Me form: posts JSON to /api/contact, which emails the owner. Carries a hidden `website` honeypot and how
 * long the form has been open (`elapsedMs`, from `performance.now()`, so a visitor's skewed clock does not matter);
 * see src/lib/contact.ts for the server's checks. If the site has no email
 * key configured, or sending fails, it offers the owner's address instead.
 * Email and phone: one of the two is needed, which HTML cannot say, so the form is `noValidate` and checks that pair itself
 * (same rules as the server); name and message keep the browser's own messages.
 * On the 3D desk the form is a second one on the page (`id` keeps their fields apart), in a panel that goes away when it is
 * closed: `keepDraft` holds what was typed, in this tab only, until it is sent.
 */
export function ContactForm({ lang, labels, email, id = 'contact', keepDraft = false }: { lang: string; labels: ContactFormLabels; email?: string; id?: string; keepDraft?: boolean }) {
  const formRef = useRef<HTMLFormElement>(null)
  const mountedAt = useRef(0)
  const [status, setStatus] = useState<Status>('idle')
  const [reach, setReach] = useState<ReachError[]>([])

  useEffect(() => {
    mountedAt.current = performance.now()
    if (keepDraft && formRef.current) restoreDraft(formRef.current)
  }, [keepDraft])

  /** Shows what is wrong with the email / phone pair and moves to the first field concerned. */
  function showReach(formEl: HTMLFormElement, errors: ReachError[]) {
    // Rendered at once, so the field already points to its message when a screen reader lands on it.
    flushSync(() => {
      setStatus('idle')
      setReach(errors)
    })
    formEl.querySelector<HTMLInputElement>(errors[0] === 'bad_phone' ? '[name="phone"]' : '[name="email"]')?.focus()
  }

  /** Typing in a field takes its own message away, and the "neither" one. */
  function clearReach(error: ReachError) {
    if (reach.length > 0) setReach(reach.filter((e) => e !== error && e !== 'no_contact'))
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const formEl = e.currentTarget
    const data = new FormData(formEl)
    const text = (k: string) => String(data.get(k) ?? '')
    const nativeOk = (k: string) => formEl.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${k}"]`)!.reportValidity()
    // In the order of the fields.
    const errors = reachErrors(text('email'), text('phone'))
    setReach(errors)
    if (!nativeOk('name')) return setStatus('idle')
    if (errors.length > 0) return showReach(formEl, errors)
    if (!nativeOk('message')) return setStatus('idle')
    setStatus('sending')
    let next: Status
    try {
      const { res, body } = await withTimeLimit(SEND_LIMIT_MS, async (signal) => {
        const res = await fetch('/api/contact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: text('name'),
            email: text('email'),
            phone: tidyPhone(text('phone').trim()) ?? '',
            company: text('company'),
            message: text('message'),
            website: text('website'),
            elapsedMs: Math.round(performance.now() - mountedAt.current),
            lang,
          }),
          signal,
        })
        return { res, body: (await res.json().catch(() => ({}))) as { error?: unknown; test?: unknown } }
      })
      if (res.status === 400 && isReachError(body.error)) return showReach(formEl, [body.error])
      next = statusOf(res, body.error, body.test)
    } catch {
      next = 'error'
    }
    if (next === 'sent') {
      formEl.reset()
      if (keepDraft) saveDraft(null)
    }
    setStatus(next)
  }

  const sending = status === 'sending'
  const message = {
    idle: '',
    sending: labels.sending,
    sent: labels.sent,
    testMode: labels.testMode,
    error: labels.error,
    invalid: labels.invalid,
    tooFast: labels.tooFast,
    rateLimited: labels.rateLimited,
    fallback: labels.fallback,
  }[status]
  const offerEmail = email && (status === 'fallback' || status === 'error' || status === 'rateLimited')
  const tone = status === 'sent' ? 'text-vsc-teal' : status === 'sending' ? 'text-vsc-muted' : 'text-[#f48771]'
  const noContact = reach.includes('no_contact')
  const badEmail = reach.includes('bad_email')
  const badPhone = reach.includes('bad_phone')
  const describedBy = (own: string | false) =>
    [noContact && `${id}-reach-error`, own, `${id}-reach-hint`].filter(Boolean).join(' ')

  return (
    <form ref={formRef} onSubmit={onSubmit} onInput={keepDraft ? (e) => saveDraft(e.currentTarget) : undefined} noValidate className="space-y-4">
      <div>
        <label htmlFor={`${id}-name`} className={label}>
          {labels.name} <span aria-hidden className="text-vsc-muted">*</span>
        </label>
        <input id={`${id}-name`} name="name" required maxLength={CONTACT_LIMITS.name} autoComplete="name" placeholder={labels.namePlaceholder} className={field} />
      </div>
      <div>
        <p id={`${id}-reach-hint`} className="mb-3 text-sm text-vsc-muted">
          {labels.reachHint}
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={`${id}-email`} className={label}>
              {labels.email}
            </label>
            <input
              id={`${id}-email`}
              name="email"
              type="email"
              maxLength={CONTACT_LIMITS.email}
              autoComplete="email"
              placeholder={labels.emailPlaceholder}
              aria-invalid={noContact || badEmail || undefined}
              aria-describedby={describedBy(badEmail && `${id}-email-error`)}
              onChange={() => clearReach('bad_email')}
              className={field}
            />
            {badEmail && (
              <p id={`${id}-email-error`} data-error className={fieldError}>
                {labels.badEmail}
              </p>
            )}
          </div>
          <div>
            <label htmlFor={`${id}-phone`} className={label}>
              {labels.phone}
            </label>
            {/* No maxLength: a browser would silently cut a pasted number, which could leave a wrong one. */}
            <input
              id={`${id}-phone`}
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder={labels.phonePlaceholder}
              aria-invalid={noContact || badPhone || undefined}
              aria-describedby={describedBy(badPhone && `${id}-phone-error`)}
              onChange={() => clearReach('bad_phone')}
              className={field}
            />
            {badPhone && (
              <p id={`${id}-phone-error`} data-error className={fieldError}>
                {labels.badPhone}
              </p>
            )}
          </div>
        </div>
        {noContact && (
          <p id={`${id}-reach-error`} data-error className={fieldError}>
            {labels.noContact}
          </p>
        )}
      </div>
      <div>
        <label htmlFor={`${id}-company`} className={label}>
          {labels.company} <span className="text-vsc-muted">({labels.optional})</span>
        </label>
        <input
          id={`${id}-company`}
          name="company"
          maxLength={CONTACT_LIMITS.company}
          autoComplete="organization"
          placeholder={labels.companyPlaceholder}
          className={field}
        />
      </div>
      <div>
        <label htmlFor={`${id}-message`} className={label}>
          {labels.message} <span aria-hidden className="text-vsc-muted">*</span>
        </label>
        <textarea
          id={`${id}-message`}
          name="message"
          required
          minLength={CONTACT_LIMITS.messageMin}
          maxLength={CONTACT_LIMITS.messageMax}
          rows={6}
          placeholder={labels.messagePlaceholder}
          className={`${field} resize-y`}
        />
      </div>
      {/* Honeypot: hidden from people (off-screen, out of the tab order, hidden from screen readers); bots fill it. */}
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor={`${id}-website`}>Website</label>
        <input id={`${id}-website`} name="website" type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={sending}
          className="inline-flex items-center rounded bg-vsc-accent px-5 py-2 text-sm font-medium text-vsc-accent-text hover:bg-vsc-remote-hover disabled:opacity-60 max-md:min-h-11"
        >
          {sending ? labels.sending : labels.send}
        </button>
        <p role="status" aria-live="polite" data-error={tone.includes('f48771') || undefined} className={`min-w-0 flex-1 text-sm ${tone}`}>
          {status !== 'sending' && message}
          {offerEmail && (
            <>
              {status === 'fallback' ? ' ' : ` ${labels.orEmail} `}
              <a href={`mailto:${email}`} className="text-vsc-link underline">
                {email}
              </a>
            </>
          )}
        </p>
      </div>
    </form>
  )
}
