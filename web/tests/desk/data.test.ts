import { describe, expect, it } from 'vitest'
import { loadContent } from '@/lib/content'
import { META } from '@/components/desk/scene/meta'
import { loadCvHtml } from '@/lib/cv/html'
import facts from '@/lib/desk/certDetails.json'
import { CERT_FRAMES, certDate, channelsFrom, DEMO_SLOTS, deskDataFrom, pickDemos, wallCerts, type DeskCert } from '@/lib/desk/data'
import { EDITOR_ICONS } from '@/lib/desk/icons'
import { PIPELINE_IDS, pipelinesFrom } from '@/lib/desk/pipelines'
import { inlineText } from '@/lib/content/inline'
import { loadDeskData } from '@/lib/desk/load'
import { CODE, CODE_CH, CODE_ROWS, EDITOR, introCode, SCREEN_W } from '@/lib/desk/screens'
import { groupSkills } from '@/lib/desk/skills'
import { deskStrings } from '@/lib/desk/strings'

describe.each(['en', 'vi'] as const)('desk data (%s)', (lang) => {
  const content = loadContent(lang)
  const { cv, editor } = loadDeskData(lang)
  const d = deskDataFrom(content, lang, { certPdfs: new Set(Object.keys(facts).map(Number)), hasFile: () => true, cv, editor })

  it('shows the first live demos in README order with real links', () => {
    expect(d.demos.length).toBeLessThanOrEqual(DEMO_SLOTS)
    expect(d.demos.map((x) => x.slug)).toEqual(pickDemos(content.projects).map((p) => p.slug))
    for (const x of d.demos) {
      expect(x.liveUrl).toMatch(/^https:\/\//)
      expect(x.href).toBe(`/${lang}/projects/${x.slug}`)
    }
  })
  it('lists every project, job and certificate of the README', () => {
    expect(d.projects).toHaveLength(content.projects.length)
    expect(d.jobs.map((j) => j.company)).toEqual(content.experience.map((e) => e.company))
    expect(d.certs.map((c) => c.name)).toEqual(content.certifications.map((c) => c.name))
  })
  it('links synced certificates to their page', () => {
    expect(d.certs.find((c) => c.no === 1)?.href).toMatch(new RegExp(`^/${lang}/`))
    expect(d.cvPage).toBe(`/${lang}/cv`)
  })
  it('shows the languages of the README, each with its flag, stars and a short word', () => {
    expect(d.languages.map((l) => l.name)).toEqual(content.languages.map((l) => l.name))
    const words = lang === 'vi' ? ['Bản ngữ', 'Chuyên nghiệp', 'Chuyên nghiệp', 'Sơ cấp'] : ['Native', 'Professional', 'Professional', 'Beginner']
    expect(d.languages.map((l) => [l.flag, l.stars, l.word])).toEqual([['vn', 5, words[0]], ['gb', 5, words[1]], ['ru', 5, words[2]], ['kr', 1, words[3]]])
  })
  it('hangs the issued certificates on the wall in both languages', () => {
    expect(wallCerts(d.certs).map((c) => c.no)).toEqual(d.certs.map((c) => c.no))
    expect(META.certs).toHaveLength(CERT_FRAMES)
  })
  it('leaves out pictures that are not there', () => {
    const none = deskDataFrom(content, lang, { certPdfs: new Set(), hasFile: () => false, cv, editor })
    expect(none.demos.every((x) => x.thumb === undefined)).toBe(true)
    expect(wallCerts(none.certs).every((c) => !c.completed)).toBe(true)
  })
  it('gives every contact channel of the README its own link', () => {
    expect(d.channels.map((c) => c.id)).toEqual(['email', 'phone', 'github', 'linkedin'])
    for (const c of d.channels) expect(c.href).toMatch({ email: /^mailto:.+@/, phone: /^tel:\+?\d{8,}$/, github: /^https:\/\/github\.com\//, linkedin: /^https:\/\/www\.linkedin\.com\// }[c.id])
    expect(d.github).toBe(d.channels[2].href)
  })
  it('shows the certificate facts that are printed on it, and none for the one in progress', () => {
    for (const x of d.certs) {
      const f = facts[String(x.no) as keyof typeof facts] as Partial<DeskCert> | undefined
      if (x.completed) {
        expect(f, `certificate ${x.no}: run scripts/render-cert-thumbs.py`).toBeDefined()
        expect(x.issuer).toBe(f?.issuer)
        expect(x.date).toMatch(/^20\d\d-\d\d-\d\d$/)
        expect(certDate(x.date as string, lang)).toContain(x.date?.slice(0, 4))
      } else {
        expect(x.date ?? x.verify ?? x.pdf ?? x.large ?? x.courses).toBeUndefined()
        expect(x.status).not.toMatch(/completed|hoàn thành/i)
      }
    }
  })
  it('names only tools and sources of the README in the example pipelines', () => {
    expect(d.pipelines.map((p) => p.id)).toEqual([...PIPELINE_IDS])
    const text = [...content.experience.flatMap((e) => e.bullets)].map(inlineText).join(' ').toLowerCase()
    for (const p of d.pipelines) {
      expect(p.proof.length).toBeGreaterThan(0)
      // The light on the wall was baked for this many steps.
      expect(p.steps).toHaveLength(META.pipes.tiles[0].length)
      for (const name of p.steps.flatMap((x) => x.names ?? [x.label.replace(/^Ứng dụng | app$/g, '')])) expect(text, name).toContain(name.toLowerCase())
    }
  })
  it('drops an example pipeline when the README no longer has the work', () => {
    expect(pipelinesFrom(lang, [])).toEqual([])
  })
  it('leaves out channels the README does not have', () => {
    expect(channelsFrom({ ...content.header, links: [] }, [])).toEqual([])
  })
  it('shows the sheet of the CV page, not a copy', () => {
    expect(d.cv).toEqual(loadCvHtml(lang))
    expect(d.cv.body.match(/<h2/g)?.length).toBeGreaterThanOrEqual(6)
  })
  it('hangs every row of the skills table on the wall, each logo once', () => {
    expect(d.skills.map((g) => g.tools)).toEqual(content.skills.map((g) => g.tools))
    const names = [...d.skills.flatMap((g) => g.logos), ...d.moreSkills].map((l) => l.name)
    expect([...names].sort()).toEqual(content.techStack.map((t) => t.name).sort())
    // The light on the wall was baked for this many balls per string.
    expect(d.skills.map((g) => g.logos.length)).toEqual(META.skills.rows.map((r) => r[3]))
    expect([...d.skills.flatMap((g) => g.logos), ...d.moreSkills].every((l) => l.cell >= 0), 'a new logo: run scripts/desk-icons.tsx').toBe(true)
  })
  it('has an icon for every row of the editor', () => {
    for (const r of d.editor.rows) expect(EDITOR_ICONS).toContain(r.icon)
    expect(d.editor.rows.filter((r) => r.selected)).toHaveLength(1)
    expect(d.editor.badge).toBe(content.projects.length)
  })
  it('fits the typed code on the screen', () => {
    const code = introCode(d)
    expect(code.length).toBeLessThanOrEqual(CODE_ROWS)
    for (const l of code) expect(CODE.x + l.reduce((n, t) => n + t.t.length, 0) * CODE_CH).toBeLessThan(SCREEN_W - EDITOR.minimap)
  })
})

describe('groupSkills', () => {
  const t = (...names: string[]) => names.map((name) => ({ name, logo: '' }))
  it('prefers the row that lists a tool by itself, then the emptier row that mentions it', () => {
    const { groups, more } = groupSkills([{ category: 'A', tools: ['React', 'Supabase (PostgreSQL)'] }, { category: 'B', tools: ['SQL (PostgreSQL)', 'Python (React)'] }], t('React', 'PostgreSQL', 'Python', 'Go'))
    expect(groups.map((g) => g.logos.map((l) => l.name))).toEqual([['React'], ['Python', 'PostgreSQL']])
    expect(more.map((l) => l.name)).toEqual(['Go'])
  })
  it('does not take part of a word for a tool', () => {
    expect(groupSkills([{ category: 'A', tools: ['Reactive systems (Golang)'] }], t('React', 'Go')).more).toHaveLength(2)
  })
})

describe('the certificate wall', () => {
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6
  it('hangs equal frames on a regular grid, the last row in the middle', () => {
    const c = META.certs
    for (const f of c) for (const k of ['w', 'h', 'aspect'] as const) expect(f[k]).toBe(c[0][k])
    const rows = [...new Set(c.map((f) => f.y))].sort((a, b) => b - a).map((y) => c.filter((f) => f.y === y).map((f) => f.x))
    expect(rows.map((r) => r.length)).toEqual([3, 3, 2])
    expect(rows[1]).toEqual(rows[0])
    const pitch = rows[0][1] - rows[0][0]
    for (const r of rows) {
      r.slice(1).forEach((x, i) => expect(near(x - r[i], pitch)).toBe(true))
      expect(near((r[0] + r[r.length - 1]) / 2, rows[0][1])).toBe(true)
    }
    const ys = [...new Set(c.map((f) => f.y))].sort((a, b) => b - a)
    expect(near(ys[0] - ys[1], ys[1] - ys[2])).toBe(true)
    // Same gap to the side as below.
    expect(Math.abs(pitch - c[0].w - (ys[0] - ys[1] - c[0].h))).toBeLessThan(0.001)
  })
})

describe('wallCerts', () => {
  const c = (no: number, over: Partial<DeskCert> = {}): DeskCert => ({ no, name: `c${no}`, status: '', completed: true, thumb: 'x', ...over })
  it('hangs the certificates with a picture and the ones in progress, no more than there are frames', () => {
    expect(wallCerts([c(1), c(2, { completed: false, thumb: undefined }), c(3, { thumb: undefined }), c(4)]).map((x) => x.no)).toEqual([1, 2, 4])
    expect(wallCerts(Array.from({ length: 12 }, (_, i) => c(i + 1)))).toHaveLength(CERT_FRAMES)
  })
})

describe('labels', () => {
  it('has every label in both languages', () => {
    const [en, vi] = [deskStrings('en'), deskStrings('vi')]
    expect(Object.keys(vi)).toEqual(Object.keys(en))
    expect(Object.keys(vi.pins)).toEqual(Object.keys(en.pins))
  })
})
