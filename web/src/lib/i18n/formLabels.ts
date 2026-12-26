import type { ContactFormLabels } from '@/components/home/ContactForm'
import type { Lang } from '@/lib/content/types'
import { ui } from './ui'

/** The Contact Me form's texts: the same on the home page and on the 3D desk. */
export function contactFormLabels(lang: Lang): ContactFormLabels {
  const t = ui(lang)
  return {
    title: t.formTitle,
    name: t.formName,
    email: t.formEmail,
    phone: t.formPhone,
    reachHint: t.formReachHint,
    noContact: t.formNoContact,
    badEmail: t.formBadEmail,
    badPhone: t.formBadPhone,
    company: t.formCompany,
    message: t.formMessage,
    optional: t.formOptional,
    namePlaceholder: t.formNamePlaceholder,
    emailPlaceholder: t.formEmailPlaceholder,
    phonePlaceholder: t.formPhonePlaceholder,
    companyPlaceholder: t.formCompanyPlaceholder,
    messagePlaceholder: t.formMessagePlaceholder,
    send: t.formSend,
    sending: t.formSending,
    sent: t.formSent,
    testMode: t.formTestMode,
    error: t.formError,
    invalid: t.formInvalid,
    tooFast: t.formTooFast,
    rateLimited: t.formRateLimited,
    fallback: t.formFallback,
    orEmail: t.formOrEmail,
  }
}
