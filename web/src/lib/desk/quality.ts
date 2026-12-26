/**
 * Render quality tier for the 3D desk, picked once from the device. The scene's light is baked into textures, so both
 * tiers look the same; `low` (phones and weak machines) loads half-size textures and draws fewer pixels.
 */
export type Quality = {
  tier: 'high' | 'low'
  /** [min, max] device pixel ratio for the canvas. */
  dpr: [number, number]
}

export type DeviceHints = {
  width: number
  height: number
  devicePixelRatio: number
  /** `(pointer: coarse)` matches: touch-first device. */
  coarsePointer: boolean
  hardwareConcurrency?: number
  /** navigator.deviceMemory (GB), Chromium only. */
  deviceMemory?: number
  /** `?quality=low|high` override, for testing. */
  override?: string | null
}

export const HIGH: Quality = { tier: 'high', dpr: [1, 1.75] }
export const LOW: Quality = { tier: 'low', dpr: [1, 1.5] }

export function pickQuality(h: DeviceHints): Quality {
  if (h.override === 'low') return LOW
  if (h.override === 'high') return HIGH
  const shortSide = Math.min(h.width, h.height)
  const phone = h.coarsePointer && shortSide < 820
  const weak = (h.hardwareConcurrency !== undefined && h.hardwareConcurrency <= 4) || (h.deviceMemory !== undefined && h.deviceMemory <= 4)
  return phone || weak ? LOW : HIGH
}

/**
 * Watches frame times and says when to lower the pixel ratio: after the first second (loading, shader warm-up), three
 * one-second windows in a row under `minFps`. Long gaps (hidden tab) do not count.
 */
export class FrameWatch {
  private t = 0
  private n = 0
  private low = 0
  private warm = 0

  constructor(private readonly minFps = 38) {}

  push(dt: number): boolean {
    if (dt > 0.5) return false
    if (this.warm < 1) {
      this.warm += dt
      return false
    }
    this.t += dt
    this.n++
    if (this.t < 1) return false
    const fps = this.n / this.t
    this.t = 0
    this.n = 0
    this.low = fps < this.minFps ? this.low + 1 : 0
    if (this.low < 3) return false
    this.low = 0
    return true
  }
}
