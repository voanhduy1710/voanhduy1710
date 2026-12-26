import type { PanelId } from '@/lib/desk/stops'
import { META } from './scene/meta'

/** The pipelines and the languages have their titles on the wall and need no label. */
export type PinId = Exclude<PanelId, 'pipelines' | 'languages'>

/** Where each label floats (metres). */
export const PIN_AT: Record<PinId, [number, number, number]> = {
  about: [-0.425, 1.635, -0.35],
  projects: [0.685, 1.635, -0.35],
  // Between the two upper groups, clear of every logo.
  skills: [0.12, 2.41, -0.66],
  certificates: [1.735, 1.5, -0.7],
  cv: [-1.2, 0.77, 0.52],
  // On the desk in front of its paws, between the CV and the keyboard.
  cat: [-0.6, 0.76, 0.42],
  window: [-1.38, 2.32, -0.75],
  contact: [1.31, 1.2, 0.1],
}

/** On tall screens the labels are larger next to the wall: there they go beside the titles, and between the plates and the monitors. */
export const PIN_AT_TALL: Partial<Record<PinId, [number, number, number]>> = {
  // Under the bookshelf, between the two titles.
  skills: [0.04, 2.545, -0.6],
  window: [-1.38, 2.62, -0.66],
  certificates: [1.735, 1.59, -0.7],
  projects: [0.685, 1.53, -0.35],
  // Clear of the CV's label, which waits at the left edge.
  cat: [-0.45, 0.76, 0.42],
}

export const PIN_IDS = Object.keys(PIN_AT) as PinId[]

/** What catches a click on the skills, left and right half: from the titles to the tool names. The plates of the pipelines begin below. */
export const SKILLS_HITS = [-0.44, 0.68].map((x) => ({ at: [x, 2.285, -0.66] as [number, number, number], size: [1.02, 0.58, 0.06] as [number, number, number] }))

/** Everything on the wall between the window and the certificates: from the desk one click anywhere on it shows the whole wall. */
export const WALL_HIT = { at: [0.12, 2.11, -0.72] as [number, number, number], size: [2.2, 0.96, 0.02] as [number, number, number] }

/** The four places on the wall in the order of lib/desk/places.ts: middle and size (metres). */
export const SPOTS = [...SKILLS_HITS.map(({ at: [x, y, z], size: [w, h] }) => ({ x, y, z, w, h })), ...META.pipes.plates.map(([x, y]) => ({ x, y, z: META.pipes.z, w: META.pipes.w, h: META.pipes.h }))]

/** The piece of wall behind the bookshelf, with the shelf's shadow on it (scripts/desk-scene/shelf.py: PATCH). The shelf itself is only to look at. */
export const SHELF_WALL = { x: 0.12, y: 2.84, z: -0.748, w: 2.42, h: 0.68 }

/** The glass plate with the languages, on the free wall under the certificates (middle and size). */
export const LANGUAGES = { x: 1.735, y: 1.29, z: -0.7, w: 0.64, h: 0.29 }

/** The label of the GitHub medallion: a link, not a stop. */
export const GITHUB_PIN = { id: 'github', at: [1.72, 1.07, -0.02] as [number, number, number] }
