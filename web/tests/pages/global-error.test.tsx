// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import GlobalError from '@/app/global-error'

afterEach(() => history.replaceState(null, '', '/'))

describe('error page', () => {
  it.each([
    ['/en/cv', 'en', 'Try again'],
    ['/vi', 'vi', 'Thử lại'],
  ])('at %s: in the language of the page, with the email address', (path, lang, again) => {
    history.replaceState(null, '', path)
    const html = renderToStaticMarkup(<GlobalError error={new Error('x')} retry={() => {}} />)
    expect(html).toContain(`<html lang="${lang}">`)
    expect(html).toContain(again)
    expect(html).toContain('href="mailto:voanhduy1710@gmail.com"')
  })
})
