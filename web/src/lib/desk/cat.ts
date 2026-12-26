/**
 * How the cat behaves, without anything to draw: it sleeps on the desk, breathes slowly, now and then an ear or the tip of its tail
 * twitches. When it is petted a hand comes, strokes its head a few times and leaves; the cat half opens its eyes, pushes its head
 * into the hand and falls asleep again. Everything moves softly towards where it should be, so nothing ever jumps. Times are seconds.
 */

/** Strokes for the first click, for each further one, and at most waiting. */
const [FIRST, MORE, MOST] = [3, 2, 5]
/** One stroke from the forehead to the neck, and the way back above the fur. */
export const STROKE_S = 1.75
export const RETURN_S = 1.0
/** With reduced motion the hand just rests on the head this long. */
export const STILL_S = 2.6
/** Pixels of stroking with the mouse or finger that ask for one more stroke. */
const DRAG_PX = 130
/** How far the eyes open while it is petted. */
const HALF = 0.42
/** From here on the hand counts as arrived: its fingers are in the fur. */
const THERE = 0.8

const ease = (from: number, to: number, dt: number, rate: number) => {
  const v = from + (to - from) * (1 - Math.exp(-dt * rate))
  return Math.abs(to - v) < 0.0005 ? to : v
}
export const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

export class CatMood {
  time = 0
  /** 0..1: how much it enjoys being stroked. */
  bliss = 0
  /** 0..1: how far the eyes are open. */
  eyes = 0
  /** 0..1: how hard it pushes its head into the hand. */
  push = 0
  /** -1..1: an ear, and the tip of the tail, twitching. */
  flick = 0
  tail = 0
  /** Hearts that should start to rise now; the drawing takes them. */
  hearts = 0
  /** The hand: how far it has come (0 out of sight .. 1 at the head), where on its way over the head, how high above the fur. */
  readonly hand = { come: 0, along: 0, lift: 0 }
  /** The drawing sets this once the hand is loaded; until then it does not start to come. */
  handReady = false
  /** It is being stroked: from when the hand has arrived until it has gone. What the page says and the purr follow this. */
  happy = false
  private strokes = 0
  private clock = 0
  private speed = 0
  private rest = 0
  private dragged = 0
  private total = 0
  private flickAt = 5
  private tailAt = 8

  /** The hand is wanted or still there. */
  get petting() {
    return this.strokes > 0 || this.rest > 0 || this.hand.come > 0.02
  }

  /** Asked for with a click, a tap or the keyboard. While the hand is there it just goes on longer. */
  pet() {
    this.strokes = Math.min(MOST, this.strokes + (this.petting ? MORE : FIRST))
    this.rest = STILL_S
  }

  /** Touched at its own stop. */
  call() {
    this.pet()
  }

  /** The visitor strokes with the mouse or a finger: the hand comes and goes on as long as they do. */
  stroke(px: number) {
    this.dragged += px
    if (this.dragged < DRAG_PX) return
    this.dragged = 0
    this.rest = STILL_S
    this.strokes = Math.max(this.strokes, this.petting ? Math.min(2, this.strokes + 1) : 2)
  }

  /** The visitor is gone: the stroke that has begun is finished, no more. A hand that has not set out yet stays away. */
  settle() {
    if (this.hand.come < 0.02) return this.cancel()
    this.strokes = Math.min(this.strokes, 1)
    this.dragged = 0
  }

  /** No hand to be had (it could not be loaded): as if nobody had asked. */
  cancel() {
    this.strokes = this.rest = this.dragged = 0
  }

  /** `still`: reduced motion. No stroking then, only the eyes and a hand at rest. Returns whether something still moves. */
  step(dt: number, still = false): boolean {
    const moving = this.move(dt, still)
    this.happy = this.petting && (this.happy || this.hand.come > THERE)
    return moving
  }

  private move(dt: number, still: boolean): boolean {
    this.time += dt
    const h = this.hand
    if (still) {
      if (this.handReady) this.rest = Math.max(0, this.rest - dt)
      const on = this.rest > 0 && this.handReady
      this.strokes = 0
      this.clock = this.speed = this.flick = this.tail = this.push = 0
      Object.assign(h, { come: on ? 1 : 0, along: 0.42, lift: 0 })
      this.bliss = on ? 1 : 0
      this.eyes = on ? HALF : 0
      return this.rest > 0
    }
    this.rest = this.strokes > 0 ? 1 : 0
    // The hand comes and goes like something with weight: a damped spring, which can turn round at any moment.
    const to = this.strokes > 0 && this.handReady ? 1 : 0
    for (let left = Math.min(dt, 0.1); left > 0; left -= 0.016) {
      const d = Math.min(left, 0.016)
      this.speed += ((to - h.come) * 22 - this.speed * 9.4) * d
      h.come = Math.min(1, Math.max(0, h.come + this.speed * d))
    }
    if (to === 0 && h.come < 0.004) h.come = this.speed = this.clock = 0
    const cycle = STROKE_S + RETURN_S
    if (h.come > 0.93 && this.strokes > 0) {
      const before = this.clock
      this.clock += dt
      if (before < STROKE_S && this.clock >= STROKE_S) {
        // One stroke done; the last one ends at the neck, and there the hand leaves.
        this.strokes--
        if (++this.total % 2 === 1) this.hearts++
      }
      if (this.clock >= cycle) this.clock -= cycle
    }
    const s = this.clock
    h.along = s < STROKE_S ? smooth(s / STROKE_S) : 1 - smooth((s - STROKE_S) / RETURN_S)
    h.lift = s < STROKE_S ? 0 : Math.sin((Math.PI * (s - STROKE_S)) / RETURN_S)
    const touch = smooth((h.come - 0.8) / 0.18) * (1 - 0.6 * h.lift)
    this.bliss = ease(this.bliss, h.come > 0.55 && this.petting ? 1 : 0, dt, h.come > 0.55 ? 2.6 : 0.8)
    this.push = ease(this.push, touch * (0.65 + 0.35 * Math.sin(Math.PI * h.along)), dt, 4)
    // The lids sink a little under every stroke.
    this.eyes = ease(this.eyes, this.bliss > 0.25 ? HALF * this.bliss * (1 - 0.45 * touch * smooth(h.along * 2)) : 0, dt, this.bliss > 0.25 ? 3 : 1.4)
    if (this.time > this.flickAt + 0.5) this.flickAt = this.time + 6 + ((this.time * 3.1) % 8)
    this.flick = this.time > this.flickAt ? Math.sin((this.time - this.flickAt) * 34) * (1 - smooth((this.time - this.flickAt) / 0.5)) : 0
    if (this.time > this.tailAt + 1.6) this.tailAt = this.time + 7 + ((this.time * 5.7) % 9)
    this.tail = this.time > this.tailAt ? Math.sin((this.time - this.tailAt) * 3.93) * (1 - smooth((this.time - this.tailAt - 0.9) / 0.7)) : 0
    return true
  }
}
