'use client'

import { DEFAULT_CONTACT_TO } from '@/lib/contact'

const TEXT = {
  en: { title: 'This page could not be shown.', again: 'Try again', email: 'If it stays like this, write to me:' },
  vi: { title: 'Không hiển thị được trang này.', again: 'Thử lại', email: 'Nếu vẫn lỗi, hãy viết cho tôi:' },
}

/**
 * Shown when a page or the frame around it breaks, in place of Next.js's own English page. It replaces the whole document, so
 * it has neither the site's styles nor its texts: both are here.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  const lang = typeof location !== 'undefined' && /^\/vi(\/|$)/.test(location.pathname) ? 'vi' : 'en'
  const t = TEXT[lang]
  return (
    <html lang={lang}>
      <body style={{ margin: 0, minHeight: '100vh', display: 'grid', placeContent: 'center', justifyItems: 'center', gap: 16, padding: 24, textAlign: 'center', background: '#1f1f1f', color: '#e6e6e6', font: '16px/1.5 system-ui, sans-serif' }}>
        <title>{t.title}</title>
        <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>{t.title}</h1>
        <button type="button" onClick={() => retry()} style={{ minHeight: 44, padding: '0 20px', border: 0, borderRadius: 4, background: '#026ec1', color: '#fff', font: 'inherit', cursor: 'pointer' }}>
          {t.again}
        </button>
        <p style={{ margin: 0 }}>
          {t.email}{' '}
          <a href={`mailto:${DEFAULT_CONTACT_TO}`} style={{ color: '#4daafc' }}>
            {DEFAULT_CONTACT_TO}
          </a>
        </p>
      </body>
    </html>
  )
}
