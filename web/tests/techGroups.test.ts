import { describe, expect, it } from 'vitest'
import { groupTechStack } from '@/lib/techGroups'

const t = (name: string) => ({ name, logo: `web/public/logos/${name}.png` })

describe('groupTechStack', () => {
  it('groups representatives and drops the hidden ones', () => {
    const groups = groupTechStack([t('Python'), t('MySQL'), t('PostgreSQL'), t('Docker')])
    expect(groups.map((g) => g.id)).toEqual(['languages', 'databases', 'infrastructure'])
    expect(groups.flatMap((g) => g.items.map((i) => i.name))).toEqual(['Python', 'PostgreSQL', 'Docker'])
  })
  it('keeps a logo the config does not know about, in a last group', () => {
    const groups = groupTechStack([t('Python'), t('Zig')])
    expect(groups.at(-1)).toMatchObject({ id: 'more', items: [{ name: 'Zig' }] })
  })
  it('keeps the configured order inside a group', () => {
    const [group] = groupTechStack([t('Docker'), t('Google Cloud Run')])
    expect(group.items.map((i) => i.name)).toEqual(['Google Cloud Run', 'Docker'])
  })
})
