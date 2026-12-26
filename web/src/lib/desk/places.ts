import { PIPELINE_IDS } from './pipelines'
import { SKILL_HALVES, type PanelId } from './stops'

/** A close-up on the wall: `#skills/data`, `#pipelines/retail`. */
export type Place = { stop: 'skills' | 'pipelines'; part: string }

/** The four close-ups in the order next and previous go through them: left skills, right skills, and the two pipelines below. */
export const PLACES: readonly Place[] = [...SKILL_HALVES.map((part) => ({ stop: 'skills', part }) as const), ...PIPELINE_IDS.map((part) => ({ stop: 'pipelines', part }) as const)]

/** Which close-up a stop and its part mean (index in `PLACES`, -1: none; `#skills` alone is the whole wall). */
export const placeOf = (stop: PanelId | null, part?: string | null): number => PLACES.findIndex((p) => p.stop === stop && p.part === part)

/** The next (1) or previous (-1) close-up, round and round; pipelines that are not on the wall are left out. */
export function stepPlace(i: number, by: 1 | -1, pipelines: readonly string[]): number {
  let k = i
  do k = (k + by + PLACES.length) % PLACES.length
  while (k !== i && PLACES[k].stop === 'pipelines' && !pipelines.includes(PLACES[k].part))
  return k
}

/** The rows of the README's skills table that hang in one half: the table goes left, right, left, right. */
export const ofHalf = <T>(groups: readonly T[], half: number): T[] => groups.filter((_, i) => i % 2 === half)
