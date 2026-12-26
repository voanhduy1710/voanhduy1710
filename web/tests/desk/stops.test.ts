import { describe, expect, it } from 'vitest'
import { LANGUAGES, PIN_AT, PIN_AT_TALL, SKILLS_HITS, SPOTS, WALL_HIT } from '@/components/desk/pins'
import { META } from '@/components/desk/scene/meta'
import { ofHalf, placeOf, PLACES, stepPlace } from '@/lib/desk/places'
import { belowWall, fitDistance, fovFor, homeStop, panelOffset, partFromHash, placeStop, placeView, shelfShows, STOP_IDS, STOPS, stopFromHash, stopPosition } from '@/lib/desk/stops'

describe('stopFromHash', () => {
  it('reads stop ids and the 2D view section ids', () => {
    expect(stopFromHash('#projects')).toBe('projects')
    expect(stopFromHash('#Contact')).toBe('contact')
    expect(stopFromHash('#experience')).toBe('cv')
    expect(stopFromHash('#skills')).toBe('skills')
  })
  it('opens the whole wall from its links and the older ones, and a pipeline from its own', () => {
    for (const h of ['#skills', '#pipelines', '#pipeline', '#data-work', '#Pipeline', '#skills/development', '#skills/data', '#Skills/Data', '#pipelines/nope']) expect(stopFromHash(h)).toBe('skills')
    for (const h of ['#pipelines/retail', '#pipelines/approvals', '#skills/retail', '#Pipelines/Retail']) expect(stopFromHash(h)).toBe('pipelines')
    expect(stopFromHash('#languages')).toBe('languages')
  })
  it('ignores home, empty, unknown and malformed hashes', () => {
    for (const h of ['', '#', '#home', '#nope', '#%E0%A4%A']) expect(stopFromHash(h)).toBeUndefined()
  })
})

describe('partFromHash', () => {
  it('reads what is open at a stop, and the stop itself', () => {
    expect(partFromHash('#certificates/3')).toBe('3')
    for (const h of ['#pipelines/retail', '#skills/retail']) expect(partFromHash(h)).toBe('retail')
    expect(stopFromHash('#certificates/3')).toBe('certificates')
  })
  it('ignores anything else', () => {
    for (const h of ['', '#certificates', '#certificates/', '#nope/3', '#skills/a b', '#skills/../x']) expect(partFromHash(h) ?? undefined).toBeUndefined()
  })
})

describe('the four places on the wall', () => {
  const all = ['retail', 'approvals']
  it('are the two halves of the skills and the two pipelines', () => {
    expect(PLACES.map((p) => `${p.stop}/${p.part}`)).toEqual(['skills/development', 'skills/data', 'pipelines/retail', 'pipelines/approvals'])
  })
  it('have an address each; the addresses without one of them show the whole wall', () => {
    const at = (h: string) => placeOf(stopFromHash(h) ?? null, partFromHash(h))
    expect(PLACES.map((p) => at(`#${p.stop}/${p.part}`))).toEqual([0, 1, 2, 3])
    expect(['#skills', '#pipelines', '#pipeline', '#data-work', '#skills/retail', '#skills/approvals', '#pipelines/nope'].map(at)).toEqual([-1, -1, -1, -1, 2, 3, -1])
    expect(['', '#certificates/1', '#cv'].map(at)).toEqual([-1, -1, -1])
  })
  it('follow each other round and round, without a pipeline that is not on the wall', () => {
    expect([0, 1, 2, 3].map((i) => stepPlace(i, 1, all))).toEqual([1, 2, 3, 0])
    expect([0, 1, 2, 3].map((i) => stepPlace(i, -1, all))).toEqual([3, 0, 1, 2])
    expect(stepPlace(1, 1, ['approvals'])).toBe(3)
    expect([stepPlace(1, 1, []), stepPlace(0, -1, [])]).toEqual([0, 1])
  })
  it('share out the rows of the skills table', () => {
    expect([ofHalf(['a', 'b', 'c', 'd'], 0), ofHalf(['a', 'b', 'c', 'd'], 1)]).toEqual([['a', 'c'], ['b', 'd']])
  })
})

describe('camera framing', () => {
  it('fits both half extents of every stop at any screen shape', () => {
    for (const id of STOP_IDS) {
      for (const aspect of [0.46, 0.5, 0.75, 1.6, 1.78, 2.4]) {
        const s = STOPS[id]
        const fov = fovFor(aspect)
        const d = fitDistance(s, fov, aspect)
        const halfH = d * Math.tan((fov * Math.PI) / 360)
        expect(halfH).toBeGreaterThanOrEqual(s.fitH - 1e-9)
        expect(halfH * aspect).toBeGreaterThanOrEqual(s.fitW - 1e-9)
      }
    }
  })
  it('keeps every camera in front of the wall and above the desk', () => {
    for (const id of STOP_IDS) {
      const [, y, z] = stopPosition(STOPS[id], 27.2, 1.6)
      expect(y).toBeGreaterThan(0.8)
      expect(z).toBeGreaterThan(-0.7)
    }
  })
  it('shows each of the four places on the wall whole and in the middle of the view', () => {
    const { rows, r, pitch } = META.skills
    for (const half of [0, 1]) {
      const s = placeStop(half)
      const mine = ofHalf(rows, half)
      for (const [x, y, , n] of mine) {
        expect(x).toBeCloseTo(s.look[0])
        expect(s.fitW).toBeGreaterThan(Math.max((n / 2) * pitch, 2.5 * pitch))
        // From the title over the balls to the second line of the names under them.
        expect(s.look[1] + s.fitH).toBeGreaterThan(y + r + 0.085)
        expect(s.look[1] - s.fitH).toBeLessThan(y - r - 0.009 - 0.0693)
      }
      const [top, low] = [Math.max(...mine.map((q) => q[1])) + r + 0.083, Math.min(...mine.map((q) => q[1])) - r - 0.078]
      expect(Math.abs((top + low) / 2 - s.look[1])).toBeLessThan(0.01)
    }
    for (const [i, [x, y]] of META.pipes.plates.entries()) {
      const s = placeStop(2 + i)
      expect([+s.look[0].toFixed(3), s.look[1]]).toEqual([x, y])
      expect(s.fitW).toBeGreaterThan(META.pipes.w / 2)
      expect(s.fitH).toBeGreaterThan(META.pipes.h / 2)
    }
  })
  it('cuts no title and no light over a pipeline, on wide screens not behind the menu either', () => {
    const { rows, r, z } = META.skills
    const bands = rows.filter((_, i) => i % 2 === 0).flatMap(([, y]) => [[y - r, y + r], [y + r + 0.01, y + r + 0.083]])
    for (const [w, h, side, bottom, menu] of [[1440, 900, 428, 0, 50], [1280, 720, 428, 0, 50], [1024, 768, 387, 0, 50], [1920, 1080, 428, 0, 50], [390, 844, 0, 420, 102], [320, 568, 0, 300, 102]]) {
      const off = panelOffset(w, h, { side, bottom, top: menu })
      const fov = fovFor(w / h)
      const s = placeView(2, fov, off.freeW, off.freeH, menu / h)
      const half = (fitDistance(s, fov, off.freeW, off.freeH) + s.look[2] - z) * Math.tan((fov * Math.PI) / 360)
      const free = s.look[1] + half * off.freeH
      const edges = w < 900 ? [free] : [free, free + (2 * half * menu) / h]
      for (const e of edges) for (const [lo, hi] of bands) expect(e > lo + 0.001 && e < hi - 0.001, `${w}x${h}: ${e} in ${lo}-${hi}`).toBe(false)
      if (w >= 900) for (const [lo] of bands) expect(lo > edges[0] && lo < edges[1]).toBe(false)
      // The pipeline itself stays whole.
      expect(Math.abs(s.look[1] - placeStop(2).look[1]) + META.pipes.h / 2).toBeLessThan(half * off.freeH)
    }
    expect(placeView(0, 27.2, 1.1, 0.94, 0.06)).toEqual(placeStop(0))
  })
  it('shows the whole wall first: all four places, from the titles to the lower edge of the plates', () => {
    const s = STOPS.skills
    for (const { x, y, w, h } of SPOTS) {
      expect(Math.abs(x - s.look[0]) + w / 2).toBeLessThan(s.fitW)
      expect(y + h / 2).toBeLessThan(s.look[1] + s.fitH)
      expect(y - h / 2).toBeGreaterThan(s.look[1] - s.fitH)
      // One click anywhere on the wall leads there.
      expect(Math.abs(x - WALL_HIT.at[0]) + w / 2).toBeLessThanOrEqual(WALL_HIT.size[0] / 2)
    }
    expect(SPOTS).toHaveLength(PLACES.length)
    // The places fill it: no more than a hand of bare wall at the sides.
    expect(s.fitW - Math.max(...SPOTS.map((q) => Math.abs(q.x - s.look[0]) + q.w / 2))).toBeLessThan(0.06)
  })
  it('shows the bookshelf whole over the skills, and leaves it out where the menu would cut it', () => {
    const shows = (stop: Parameters<typeof shelfShows>[0], w: number, h: number, edge: number, bottom = 0) => {
      const off = panelOffset(w, h, { side: 0, bottom, top: edge })
      return shelfShows(stop, fovFor(w / h), off, h, edge)
    }
    for (const [w, h, end] of [[1920, 1080, 167], [1440, 900, 167], [1024, 768, 167], [800, 960, 167], [390, 844, 197], [320, 568, 230]]) expect(shows(STOPS.skills, w, h, end, belowWall(w, h, end)), `${w}x${h}`).toBe(true)
    expect(shows(homeStop(1.6), 1440, 900, 50)).toBe(false)
    expect(shows(homeStop(1.33), 1024, 768, 50)).toBe(false)
    for (const i of [0, 1, 2, 3]) expect(shows(placeStop(i), 1440, 900, 50)).toBe(false)
  })
  it('gives every place its own click area', () => {
    const { rows, r, pitch } = META.skills
    const boxes = [...SKILLS_HITS.map((h) => ({ x: h.at[0], y: h.at[1], w: h.size[0], h: h.size[1] })), ...META.pipes.plates.map(([x, y]) => ({ x, y, w: META.pipes.w, h: META.pipes.h })), LANGUAGES, ...META.certs]
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) expect(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2).toBe(true)
    rows.forEach(([x, y, , n], i) => {
      const h = SKILLS_HITS[i % 2]
      expect(Math.abs(x - h.at[0]) + ((n - 1) / 2) * pitch + r).toBeLessThan(h.size[0] / 2)
      expect(y + r).toBeLessThan(h.at[1] + h.size[1] / 2)
      expect(y - r).toBeGreaterThan(h.at[1] - h.size[1] / 2)
      // The label between the two halves is clear of every ball.
      const d = Math.hypot(Math.max(0, Math.abs(PIN_AT.skills[0] - x) - ((n - 1) / 2) * pitch), PIN_AT.skills[1] - y)
      expect(d - r).toBeGreaterThan(0.12)
    })
  })
  it('hangs the languages on free wall: under the certificates, clear of their label and of the contact label', () => {
    const { x, y, w, h } = LANGUAGES
    const certs = Math.min(...META.certs.map((c) => c.y - c.h / 2))
    expect(y + h / 2).toBeLessThan(certs - 0.06)
    for (const at of [PIN_AT.certificates, PIN_AT_TALL.certificates ?? PIN_AT.certificates]) expect(at[1] - 0.025).toBeGreaterThan(y + h / 2)
    const s = STOPS.languages
    expect([s.look[0], s.look[1]]).toEqual([x, y])
    expect(s.fitW).toBeGreaterThan(w / 2)
    expect(s.fitH).toBeGreaterThan(h / 2)
  })
  it('keeps the wide overview close to where the light was baked from (reflections are baked in)', () => {
    const [x, y, z] = stopPosition(homeStop(16 / 9), fovFor(16 / 9), 16 / 9)
    expect(x).toBeCloseTo(0, 5)
    expect(Math.abs(y - 2.6)).toBeLessThan(0.2)
    expect(Math.abs(z - 4.35)).toBeLessThan(0.5)
  })
  it('comes closer and looks down more on phones', () => {
    expect(homeStop(0.46).fitW).toBeLessThan(STOPS.home.fitW * 0.65)
    const steep = (s: { dir: readonly number[] }) => s.dir[1] / s.dir[2]
    expect(steep(homeStop(0.46))).toBeGreaterThan(steep(STOPS.home) * 1.5)
    expect(homeStop(1.2)).toBe(STOPS.home)
  })
})

describe('belowWall', () => {
  it('centres the wall in wide windows and hangs it close under the note in tall ones', () => {
    expect(belowWall(1440, 900, 110)).toBe(0)
    expect(belowWall(1024, 768, 110)).toBe(0)
    for (const [w, h, top] of [[800, 960, 110], [390, 844, 166], [320, 568, 166]]) {
      const bottom = belowWall(w, h, top)
      const off = panelOffset(w, h, { side: 0, bottom, top })
      const fov = fovFor(w / h)
      const { fitW, fitH } = STOPS.skills
      // Still as wide as the window, with the rest of the desk below it.
      expect(fitDistance(STOPS.skills, fov, off.freeW, off.freeH)).toBeCloseTo(fitDistance({ fitW, fitH: 0 }, fov, off.freeW))
      // 18 to 28 pixels of air above and below, less on narrow screens.
      expect(Math.abs(h - top - bottom - (w * fitH) / fitW - 2 * (w === 800 ? 28 : 18))).toBeLessThan(1)
    }
  })
})

describe('panelOffset', () => {
  it('leaves the view alone without a panel', () => {
    expect(panelOffset(1440, 900, null)).toEqual({ x: 0, y: 0, freeW: 1.6, freeH: 1 })
  })
  it('centres the view in the area beside a side panel', () => {
    const o = panelOffset(1440, 900, { side: 440, bottom: 0 })
    expect(o.x).toBe(220)
    expect(o.freeW).toBeCloseTo(1000 / 900)
  })
  it('centres the view above a bottom sheet and never collapses', () => {
    expect(panelOffset(390, 844, { side: 0, bottom: 444 })).toMatchObject({ x: 0, y: 222 })
    expect(panelOffset(390, 844, { side: 0, bottom: 844 }).freeH).toBeCloseTo(0.25)
  })
  it('leaves the menu on top free as well', () => {
    // Free part: 100..400 of 844 px, so its middle (250) is 172 px above the middle of the screen.
    expect(panelOffset(390, 844, { side: 0, bottom: 444, top: 100 })).toMatchObject({ y: 172, freeH: 300 / 844 })
    expect(panelOffset(390, 844, { side: 0, bottom: 0, top: 100 }).y).toBe(-50)
  })
})
