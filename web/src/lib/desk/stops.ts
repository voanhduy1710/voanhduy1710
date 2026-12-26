/**
 * Camera stops of the 3D desk. Each stop names a point to look at, the direction the camera sits in from it, and
 * the half-width / half-height of the area that must fit on screen. The distance is worked out per screen
 * (`fitDistance`), so the same stop frames well on a wide monitor and on a tall phone. Units are metres in the
 * scene (desk top at y = 0.75, back wall at z = -0.75).
 */

import { PIPELINE_IDS } from './pipelines'

export const STOP_IDS = ['home', 'about', 'projects', 'skills', 'pipelines', 'certificates', 'languages', 'cv', 'contact', 'cat', 'window'] as const
/** The two halves of the skill lights: the groups in the left column (warm glass) and in the right one (teal). */
export const SKILL_HALVES = ['development', 'data'] as const
export type SkillHalf = (typeof SKILL_HALVES)[number]

export type StopId = (typeof STOP_IDS)[number]
/** Every stop but the overview opens a panel. */
export type PanelId = Exclude<StopId, 'home'>

export type Vec3 = readonly [number, number, number]

export type Stop = {
  look: Vec3
  /** From `look` towards the camera; need not be normalised. */
  dir: Vec3
  /** Half extents (metres, in the plane through `look`) that must stay in view. */
  fitW: number
  fitH: number
}

/** The bookshelf, the skills and the pipelines. */
const WALL: Stop = { look: [0.12, 2.33, -0.68], dir: [0, 0.03, 1], fitW: 1.11, fitH: 0.68 }

export const STOPS: Record<StopId, Stop> = {
  // The overview is the view the lighting was baked for (scripts/desk-scene/scene.py: CAM, LOOK, VFOV).
  home: { look: [0, 1.385, -0.47], dir: [0, 1.215, 4.82], fitW: 2.2, fitH: 1.2 },
  // Straight in front of the screen (scene.py: MON_TURN, MON_TILT), so the live editor lies on it as a plain rectangle.
  about: { look: [-0.4238, 1.2862, -0.3176], dir: [Math.sin(0.1) * Math.cos(0.1), Math.sin(0.1), Math.cos(0.1) * Math.cos(0.1)], fitW: 0.55, fitH: 0.352 },
  projects: { look: [0.685, 1.28, -0.33], dir: [-0.12, 0.14, 1], fitW: 0.6, fitH: 0.39 },
  // The whole wall: four groups of skill lights and both example pipelines (scripts/desk-scene/scene.py: SKILLS, PIPES). One of
  // its four places from close by is `placeStop`; the pipelines have no view of their own.
  skills: WALL,
  pipelines: WALL,
  certificates: { look: [1.735, 1.97, -0.72], dir: [-0.1, 0.04, 1], fitW: 0.52, fitH: 0.49 },
  // The glass plate under the certificates (components/desk/pins.ts: LANGUAGES).
  languages: { look: [1.735, 1.29, -0.7], dir: [-0.05, 0.05, 1], fitW: 0.36, fitH: 0.17 },
  cv: { look: [-1.05, 0.76, 0.265], dir: [0.1, 1.2, 0.95], fitW: 0.32, fitH: 0.3 },
  contact: { look: [1.2, 0.9, 0.05], dir: [-0.22, 0.42, 1], fitW: 0.52, fitH: 0.32 },
  cat: { look: [-0.64, 0.945, 0.07], dir: [0.2, 0.36, 1], fitW: 0.4, fitH: 0.27 },
  window: { look: [-1.72, 1.8, -0.9], dir: [0.3, 0.13, 1], fitW: 0.72, fitH: 0.72 },
}

/** The upper front edge of the highest book on the shelf (scripts/desk-scene/shelf.py). */
const SHELF_TOP: Vec3 = [0.12, 2.949, -0.59]

/**
 * Whether a view shows the bookshelf whole, with every book below `edge` (pixels: where the menu or the note ends). Where the menu or the edge of the
 * screen would cut through the books, the shelf is left out. `off`: see `panelOffset`.
 */
export function shelfShows(stop: Stop, fovDeg: number, off: { y: number; freeW: number; freeH: number }, height: number, edge: number): boolean {
  const at = stopPosition(stop, fovDeg, off.freeW, off.freeH)
  const [dy, dz] = [stop.look[1] - at[1], stop.look[2] - at[2]]
  const flat = Math.hypot(stop.look[0] - at[0], dz)
  const [up, away] = [SHELF_TOP[1] - at[1], Math.hypot(SHELF_TOP[0] - at[0], SHELF_TOP[2] - at[2])]
  const angle = Math.atan2(up, away) - Math.atan2(dy, flat)
  return height / 2 - ((height / 2) * Math.tan(angle)) / Math.tan((fovDeg * Math.PI) / 360) - off.y >= edge
}

/** From the left column of the wall to the right one. */
const COLUMN = 1.12

/** The left skills with their names, and the left pipeline. */
const LEFT_SKILLS: Stop = { look: [-0.44, 2.266, -0.65], dir: [0, 0.03, 1], fitW: 0.505, fitH: 0.315 }
const LEFT_PIPELINE: Stop = { look: [-0.44, 1.815, -0.7], dir: [0, 0.03, 1], fitW: 0.525, fitH: 0.16 }

/** One of the four close-ups on the wall (lib/desk/places.ts), each centred in the view: left and right skills, left and right pipeline. */
export function placeStop(place: number): Stop {
  const s = place < 2 ? LEFT_SKILLS : LEFT_PIPELINE
  return place % 2 ? { ...s, look: [s.look[0] + COLUMN, s.look[1], s.look[2]] } : s
}

/** Heights on the wall where nothing is written and no light hangs: over the pipelines, over the titles of the lower row, over everything. */
const GAPS = [[1.955, 2.035], [2.275, 2.335], [2.57, Infinity]] as const

/**
 * A place as this screen shows it. Over a pipeline the lower row of skills comes into view: the picture moves up or down a little, so that
 * its upper edge lies in a gap and no title is cut in half or sits behind the menu. `menu` / `header`: where the menu, and the menu with the name
 * beside it, end (divided by the view height).
 */
export function placeView(place: number, fovDeg: number, freeW: number, freeH = 1, menu = 0, header = menu): Stop {
  const s = placeStop(place)
  if (place < 2) return s
  const d = fitDistance(s, fovDeg, freeW, freeH)
  // The skills hang 5 cm in front of the plates.
  const view = 2 * (d - 0.05) * Math.tan((fovDeg * Math.PI) / 360)
  const top = s.look[1] + view * (freeH / 2 - (header - menu))
  const room = 0.75 * ((view * freeH) / 2 - s.fitH)
  const move = (behind: number) =>
    GAPS.filter(([lo, hi]) => hi - lo >= behind)
      .map(([lo, hi]) => Math.min(Math.max(top, lo), hi - behind) - top)
      .filter((m) => Math.abs(m) <= room)
      .sort((a, b) => Math.abs(a) - Math.abs(b))[0]
  // On phones the menu is higher than a gap: there at least its lower edge does not cut a title.
  const by = move(view * header) ?? move(0) ?? 0
  return { ...s, look: [s.look[0], s.look[1] + by, s.look[2]] }
}

/**
 * The overview for this screen shape. Wide screens show the whole desk. On a tall phone that would be a thin strip between
 * bare wall and floor, so the camera comes closer and looks down more: wall lights, monitor, lamp, cat and keyboard fill the
 * screen, and the rest of the desk is a drag or a label away.
 */
export function homeStop(aspect: number): Stop {
  const wide = STOPS.home
  if (aspect >= 1.2) return wide
  const t = Math.min(1, Math.max(0, (1.2 - aspect) / 0.6))
  const mix = (a: number, b: number) => a + (b - a) * t
  // Short phones: a little higher, so the labels have a row of their own between the menu and the wall lights.
  const lift = 0.16 * Math.min(1, Math.max(0, (aspect - 0.47) / 0.09)) * Math.min(1, Math.max(0, (0.72 - aspect) / 0.1))
  return { look: [mix(0, -0.22), mix(wide.look[1], 1.36) + lift, mix(wide.look[2], -0.2)], dir: [0, mix(wide.dir[1], 2.7), mix(wide.dir[2], 4.2)], fitW: mix(wide.fitW, 0.9), fitH: wide.fitH }
}

export const isStopId = (v: string): v is StopId => (STOP_IDS as readonly string[]).includes(v)

/**
 * URL hash -> stop. The stop ids themselves, plus the 2D view's section ids so a link to a section of the home
 * page opens the matching stop on the desk, and the names the skills stop had before.
 */
const HASH_ALIASES: Record<string, PanelId> = { experience: 'cv', certifications: 'certificates', pipeline: 'skills', 'data-work': 'skills' }

export function stopFromHash(hash: string): PanelId | undefined {
  let id = hash.replace(/^#/, '').split('/')[0]
  try {
    id = decodeURIComponent(id)
  } catch {} // malformed escape in a hand-typed link: use it as is
  id = id.trim().toLowerCase()
  if (!id || id === 'home') return undefined
  // One wall, two names: `#skills` and `#pipelines` show all of it, `#pipelines/retail` one pipeline. `#skills/retail` is a link from
  // when the pipelines were a part of the skills.
  if (id === 'skills' || id === 'pipelines') {
    const part = /^#[^/]+\/(.+)$/.exec(hash)?.[1].toLowerCase() ?? ''
    return (PIPELINE_IDS as readonly string[]).includes(part) ? 'pipelines' : 'skills'
  }
  if (isStopId(id)) return id as PanelId
  return HASH_ALIASES[id]
}

/** The thing opened at a stop: `#certificates/3` -> `3`, `#pipelines/retail` -> `retail`, `#skills/data` -> `data`. */
export function partFromHash(hash: string): string | undefined {
  return stopFromHash(hash) && /^#[^/]+\/([\w-]{1,40})$/.exec(hash)?.[1].toLowerCase()
}

/**
 * Distance from `look` at which a `fitW` x `fitH` area fits a view with this vertical FOV (degrees). `freeW` and
 * `freeH` are the free part of the view (not under a panel) divided by the full view height, so with no panel
 * `freeW` is the aspect and `freeH` is 1.
 */
export function fitDistance(stop: Pick<Stop, 'fitW' | 'fitH'>, fovDeg: number, freeW: number, freeH = 1): number {
  const t = Math.tan((fovDeg * Math.PI) / 360)
  return Math.max(stop.fitH / (t * Math.max(freeH, 0.01)), stop.fitW / (t * Math.max(freeW, 0.01)))
}

/** Camera position for a stop (see `fitDistance` for `freeW` / `freeH`). */
export function stopPosition(stop: Stop, fovDeg: number, freeW: number, freeH = 1): [number, number, number] {
  const d = fitDistance(stop, fovDeg, freeW, freeH)
  const [dx, dy, dz] = stop.dir
  const len = Math.hypot(dx, dy, dz) || 1
  return [stop.look[0] + (dx / len) * d, stop.look[1] + (dy / len) * d, stop.look[2] + (dz / len) * d]
}

/** Vertical FOV for a view: a calm long lens on wide screens, wider on tall ones so the camera stays in the room. */
export function fovFor(aspect: number): number {
  if (aspect >= 1.2) return 27.2
  if (aspect >= 0.8) return 34
  return 40
}

/**
 * The whole wall under its note, which ends at `top` (pixels): wide windows centre it in the rest of the screen. In tall ones that would
 * leave an empty strip above it, so it hangs close under the note and the desk shows below. Returns the pixels to leave out at the bottom.
 */
export function belowWall(width: number, height: number, top: number): number {
  if (width / height >= 1.2) return 0
  // About as much room over the bookshelf as between it and the skills.
  const gap = Math.min(28, Math.max(18, width * 0.035))
  return Math.max(0, Math.round(height - top - (width * WALL.fitH) / WALL.fitW - 2 * gap))
}

/**
 * The part of the screen the panel and the top menu leave free for the 3D view. A side panel (wide screens) shifts the
 * view left, a bottom sheet (narrow screens) shifts it up, the menu shifts it down; `x` / `y` are the camera view offset in
 * pixels and `freeW` / `freeH` the free area divided by the view height (inputs for `fitDistance`).
 */
export function panelOffset(width: number, height: number, cover: { side: number; bottom: number; top?: number } | null) {
  const h = Math.max(height, 1)
  const { side = 0, bottom = 0, top = 0 } = cover ?? {}
  const freeX = side > 0 ? Math.max(width - side, width * 0.35) : width
  const freeY = Math.max(height - bottom - top, height * 0.25)
  // `+ 0` turns -0 into 0.
  return { x: (width - freeX) / 2 + 0, y: (height - freeY) / 2 - Math.min(top, height - freeY) + 0, freeW: freeX / h, freeH: freeY / h }
}
