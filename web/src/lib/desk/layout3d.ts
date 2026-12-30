/** Places of small things in the scene that both the drawing and the click tests need (metres). */

/** The owner as a doll (scripts/mascot.py), a flat upright picture: the middle of its feet on the desk, and its size. */
export const DOLL = { x: 0.985, y: 0.75, z: 0.31, w: 0.164, h: 0.44 }

/** The mug (scripts/desk-scene/scene.py, `mug`): its axis, and the outside radius at two heights. */
const MUG = { x: 1.31, z: 0.1, y0: 0.793, r0: 0.102, y1: 0.983, r1: 0.106 }
/** Direction the marks face, from straight ahead (radians, towards +x): between the overview and the contact stop. */
const FACING = -0.24
export const MARK_SIZE = 0.056

export const mugRadius = (y: number) => MUG.r0 + ((y - MUG.y0) / (MUG.y1 - MUG.y0)) * (MUG.r1 - MUG.r0)

export type MugMark = { angle: number; y: number; at: [number, number, number] }

/** Where `count` marks sit on the mug: two in a row, a last odd one in the middle. */
export function mugMarks(count: number): MugMark[] {
  const rows = Math.ceil(count / 2)
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / 2)
    const alone = i === count - 1 && count % 2 === 1
    const angle = FACING + (alone ? 0 : i % 2 ? 0.36 : -0.36)
    const y = 0.884 + ((rows - 1) / 2 - row) * 0.076
    return { angle, y, at: mugPoint(angle, y) }
  })
}

/** A point on the outside of the mug, `lift` in front of the glaze. */
export function mugPoint(angle: number, y: number, lift = 0): [number, number, number] {
  const r = mugRadius(y) + lift
  return [MUG.x + Math.sin(angle) * r, y, MUG.z + Math.cos(angle) * r]
}

/** Middle of ball `k` of `n` on a string whose middle is `x`. */
export const ballX = (x: number, k: number, n: number, pitch: number) => x + (k - (n - 1) / 2) * pitch
