import raw from './meta.json'

export type V3 = [number, number, number]

type Meta = {
  /** The cat (scripts/desk-scene/cat.py): where it stands, its joints in its own space, and how it holds its head. */
  cat: {
    at: V3
    turn: number
    scale: number
    neck: V3
    headAt: V3
    eyes: V3[]
    eyeR: number; eyeAxis: V3
    lidAxis: V3
    /** How far the eyes open while it is petted, 0..1 of wide open. */
    lidSlide: number
    earBase: V3
    tailRoot: V3
    whiskers: V3[][]
    pose: { rotation: V3[]; move: V3 }
  }
  bulb: V3
  steam: V3
  /** The skill lights on the wall. Rows: middle x, y, colour, number of balls the light was baked for. */
  skills: { z: number; r: number; pitch: number; rows: [number, number, 'amber' | 'teal', number][] }
  /** The glass plates of the two example pipelines (middle x, y) and where the tiles sit on them (x from the middle). */
  pipes: { z: number; w: number; h: number; r: number; plates: [number, number][]; tiles: number[][] }
  /** The certificate frames: middle, outside size, and width / height of the picture. */
  certs: { x: number; y: number; w: number; h: number; aspect: number }[]
  /** UV cells (corner points) of the `paper` texture: 0 = CV, then one per certificate frame. */
  paperCells: [number, number][][]
}

/** Positions exported by scripts/desk-scene/bake.py together with the geometry (metres, three.js axes). */
export const META = raw as unknown as Meta
