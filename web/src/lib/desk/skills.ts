import type { SkillRow, TechItem } from '@/lib/content/types'
import { SKILL_LOGOS } from './icons'

/** A tool with a logo: its name in the README and its cell in the skills sheet (-1: a new logo that is not in the sheet yet). */
export type SkillLogo = { name: string; cell: number }
/** One row of the README's skills table with the logos that belong to it. */
export type SkillGroup = { category: string; tools: string[]; logos: SkillLogo[] }

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
/** `Python (Pandas, Polars)` -> `python`. */
const head = (tool: string) => key(tool.split('(')[0])
const mentions = (tool: string, name: string) => ` ${key(tool)} `.includes(` ${name} `)

/**
 * Sorts the README's tech-stack logos into the categories of its skills table, using only what the table says:
 * a category that lists the tool by itself comes first; a tool that is only mentioned inside brackets goes to a category
 * that mentions it, and of several to the one with the fewest logos so far. Logos the table does not mention are `more`.
 */
export function groupSkills(skills: readonly SkillRow[], techStack: readonly TechItem[]): { groups: SkillGroup[]; more: SkillLogo[] } {
  const picked: SkillLogo[][] = skills.map(() => [])
  const more: SkillLogo[] = []
  const logo = (t: TechItem): SkillLogo => ({ name: t.name, cell: (SKILL_LOGOS as readonly string[]).indexOf(t.name) })
  const choices = techStack.map((t) => {
    const name = key(t.name)
    const own = skills.findIndex((s) => s.tools.some((x) => head(x) === name))
    if (own >= 0) return { t, at: [own] }
    return { t, at: skills.flatMap((s, i) => (s.tools.some((x) => mentions(x, name)) ? [i] : [])) }
  })
  for (const { t, at } of choices) {
    if (at.length === 1) picked[at[0]].push(logo(t))
    else if (!at.length) more.push(logo(t))
  }
  for (const { t, at } of choices) {
    if (at.length < 2) continue
    const best = at.reduce((a, b) => (picked[b].length <= picked[a].length ? b : a))
    picked[best].push(logo(t))
  }
  return { groups: skills.map((s, i) => ({ category: s.category, tools: s.tools, logos: picked[i] })), more }
}

/** The logo that stands for a tool of the table, if there is one. */
export const logoOf = (tool: string, logos: readonly SkillLogo[]) => logos.find((l) => l.cell >= 0 && head(tool) === key(l.name))
