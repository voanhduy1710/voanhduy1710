import type { TechItem } from '@/lib/content/types'

export type TechGroupId = 'languages' | 'frameworks' | 'databases' | 'infrastructure' | 'data' | 'more'

/**
 * The Skills grid shows representatives per group, not every logo (the full list stays in the skills table).
 * Logo names match the `alt` of the README's tech-stack logos; each group keeps this order.
 */
const GROUPS: readonly { id: Exclude<TechGroupId, 'more'>; items: readonly string[] }[] = [
  { id: 'languages', items: ['Python', 'TypeScript'] },
  { id: 'frameworks', items: ['React', 'FastAPI'] },
  { id: 'databases', items: ['PostgreSQL', 'Google BigQuery', 'DuckDB'] },
  { id: 'infrastructure', items: ['Google Cloud Run', 'Docker', 'GitHub Actions', 'Cloudflare'] },
  { id: 'data', items: ['Power BI', 'Google Apps Script', 'Selenium', 'Dagster'] },
]

/** Logos left out on purpose: covered by a representative above (e.g. Supabase and MySQL by PostgreSQL). */
const HIDDEN = new Set(['Supabase', 'MySQL', 'Render', 'Railway', 'Microsoft Azure', 'Lark Suite'])

export type TechGroup = { id: TechGroupId; items: TechItem[] }

export function groupTechStack(techStack: readonly TechItem[]): TechGroup[] {
  const byName = new Map(techStack.map((t) => [t.name, t]))
  const known = new Set<string>(HIDDEN)
  const groups: TechGroup[] = GROUPS.map(({ id, items }) => ({
    id,
    items: items.flatMap((name) => {
      known.add(name)
      const tech = byName.get(name)
      return tech ? [tech] : []
    }),
  }))
  // A logo added to the README later must not vanish silently.
  const more = techStack.filter((t) => !known.has(t.name))
  if (more.length) groups.push({ id: 'more', items: more })
  return groups.filter((g) => g.items.length > 0)
}
