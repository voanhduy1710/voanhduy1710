import type { Lang } from '@/lib/content/types'
import { flagSrc, type FlagId } from '@/lib/flags'
import { MOST_STARS, STAR_POINTS, starsText, type SpokenLanguage } from '@/lib/spokenLanguages'

/** The name of the language stands beside it, so the flag says nothing to a screen reader. */
export function LanguageFlag({ id, className }: { id: FlagId; className: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- a drawing in the page itself, there is nothing to load or resize
  return <img src={flagSrc(id)} alt="" width={24} height={16} className={className} />
}

const STAR = STAR_POINTS.map(([x, y]) => `${(8 + x * 7).toFixed(2)},${(8.6 + y * 7).toFixed(2)}`).join(' ')

/** Stars, then the word: "5 of 5, Professional" for a screen reader. */
export function LanguageLevel({ level: { stars, word }, lang, starsClass, wordClass }: { level: SpokenLanguage; lang: Lang; starsClass: string; wordClass?: string }) {
  return (
    <>
      {stars !== undefined && (
        <>
          <span className="sr-only">{starsText(stars, lang)}, </span>
          <svg viewBox={`0 0 ${MOST_STARS * 17} 16`} className={starsClass} data-stars={stars} aria-hidden="true">
            {Array.from({ length: MOST_STARS }, (_, i) => (
              <polygon key={i} points={STAR} transform={`translate(${i * 17} 0)`} strokeLinejoin="round" {...(i < stars ? { fill: 'currentColor', stroke: 'currentColor' } : { fill: 'none', stroke: 'currentColor', strokeOpacity: 0.55 })} />
            ))}
          </svg>
        </>
      )}
      <span className={wordClass}>{word}</span>
    </>
  )
}
