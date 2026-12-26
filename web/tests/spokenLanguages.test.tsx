import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LanguageLevel } from '@/components/LanguageLevel'
import { flagSrc } from '@/lib/flags'
import { spokenLanguages } from '@/lib/spokenLanguages'

const read = (html: string) => html.replace(/<[^>]+>/g, '')

describe('the languages', () => {
  it('a level is stars for the eye and text for a screen reader', () => {
    const [en] = spokenLanguages([{ name: 'English', level: 'whatever the README says' }], 'en')
    const html = renderToStaticMarkup(<LanguageLevel level={en} lang="en" starsClass="" />)
    expect(read(html)).toBe('5 of 5, Professional')
    expect(html.match(/fill="currentColor"/g)).toHaveLength(5)
    const [vi] = spokenLanguages([{ name: 'Tiếng Hàn', level: '' }], 'vi')
    const few = renderToStaticMarkup(<LanguageLevel level={vi} lang="vi" starsClass="" />)
    expect(read(few)).toBe('1 trên 5, Sơ cấp')
    expect(few.match(/<polygon/g)).toHaveLength(5)
    expect(few.match(/fill="currentColor"/g)).toHaveLength(1)
  })
  it('one that is not known keeps the words of the README', () => {
    const [l] = spokenLanguages([{ name: 'French', level: 'Conversational' }], 'en')
    expect(l).toEqual({ name: 'French', word: 'Conversational' })
    expect(read(renderToStaticMarkup(<LanguageLevel level={l} lang="en" starsClass="" />))).toBe('Conversational')
  })
  it('flags are pictures of one shape, not emoji', () => {
    for (const f of ['vn', 'gb', 'ru', 'kr'] as const) expect(decodeURIComponent(flagSrc(f))).toMatch(/^data:image\/svg\+xml,<svg [^>]*width="360" height="240"/)
  })
})
