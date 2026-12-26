import type { Lang, LanguageItem } from '@/lib/content/types'
import type { FlagId } from './flags'

/**
 * The languages the owner speaks, as the desk and the home page show them: a flag, stars and one short word. Which languages there are and
 * their names come from the README; stars and word are the owner's own choice for the site, so a changed level in the README is changed here too.
 */
export type SpokenLanguage = { name: string; flag?: FlagId; stars?: number; word: string }

export const MOST_STARS = 5

const KNOWN: { names: Record<Lang, string>; flag: FlagId; stars: number; word: Record<Lang, string> }[] = [
  { names: { en: 'Vietnamese', vi: 'Tiếng Việt' }, flag: 'vn', stars: 5, word: { en: 'Native', vi: 'Bản ngữ' } },
  { names: { en: 'English', vi: 'Tiếng Anh' }, flag: 'gb', stars: 5, word: { en: 'Professional', vi: 'Chuyên nghiệp' } },
  { names: { en: 'Russian', vi: 'Tiếng Nga' }, flag: 'ru', stars: 5, word: { en: 'Professional', vi: 'Chuyên nghiệp' } },
  { names: { en: 'Korean', vi: 'Tiếng Hàn' }, flag: 'kr', stars: 1, word: { en: 'Beginner', vi: 'Sơ cấp' } },
]

/** A language that is not known here keeps the README's words, without flag and stars. */
export function spokenLanguages(list: readonly LanguageItem[], lang: Lang): SpokenLanguage[] {
  return list.map(({ name, level }) => {
    const k = KNOWN.find((l) => l.names[lang] === name)
    return k ? { name, flag: k.flag, stars: k.stars, word: k.word[lang] } : { name, word: level }
  })
}

/** For screen readers, which do not see the stars. */
export const starsText = (stars: number, lang: Lang) => (lang === 'vi' ? `${stars} trên ${MOST_STARS}` : `${stars} of ${MOST_STARS}`)

/** Corners of a five-pointed star of radius 1 around 0, the first one on top. */
export const STAR_POINTS: readonly (readonly [number, number])[] = Array.from({ length: 10 }, (_, i) => {
  const r = i % 2 ? 0.45 : 1
  const a = (Math.PI * i) / 5
  return [r * Math.sin(a), -r * Math.cos(a)] as const
})
