/**
 * The cat's purr, made here from filtered noise (no sound file). It starts only when the visitor strokes the cat, stays quiet,
 * and can be muted; that choice is kept on this device.
 */
export const PURR_KEY = 'desk-purr'
const LOUD = 0.16

export function purrMuted(): boolean {
  try {
    return localStorage.getItem(PURR_KEY) === 'off'
  } catch {
    return false
  }
}

export function savePurrMuted(muted: boolean) {
  try {
    if (muted) localStorage.setItem(PURR_KEY, 'off')
    else localStorage.removeItem(PURR_KEY)
  } catch {
    // Blocked storage: the choice lasts for this visit.
  }
}

/** Two breaths of purring: low noise in 26 beats a second, a little louder and higher breathing in than out. It loops without a seam. */
export function purrSamples(rate: number): Float32Array<ArrayBuffer> {
  const seconds = 3
  const n = Math.round(rate * seconds)
  const out = new Float32Array(n)
  let seed = 7
  let low = 0
  let lower = 0
  // Twice over, so that the filters end as they began and the loop has no click.
  for (let pass = 0; pass < 2; pass++) {
    seed = 7
    for (let i = 0; i < n; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0
      const t = i / rate
      const breath = Math.sin((2 * Math.PI * 2 * t) / seconds)
      const beat = 0.5 + 0.5 * Math.cos(2 * Math.PI * 26 * t)
      const f = 0.03 + 0.012 * breath
      low += (seed / 2147483648 - 1 - low) * f
      lower += (low - lower) * f
      out[i] = lower * (0.12 + beat * beat * beat) * (0.72 + 0.28 * breath)
    }
  }
  let peak = 0
  for (const v of out) peak = Math.max(peak, Math.abs(v))
  return peak ? out.map((v) => v / peak) : out
}

export class Purr {
  private ctx: AudioContext | null = null
  private gain: GainNode | null = null
  private on = false
  muted = false

  /** Louder while `on`; the first call that wants sound builds it. */
  play(on: boolean) {
    this.on = on
    if (on && !this.muted && !this.ctx) this.start()
    this.apply()
  }

  mute(muted: boolean) {
    this.muted = muted
    this.play(this.on)
  }

  private start() {
    try {
      const ctx = new AudioContext()
      const data = purrSamples(ctx.sampleRate)
      const buffer = ctx.createBuffer(1, data.length, ctx.sampleRate)
      buffer.copyToChannel(data, 0)
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.loop = true
      const gain = ctx.createGain()
      gain.gain.value = 0
      source.connect(gain).connect(ctx.destination)
      source.start()
      this.ctx = ctx
      this.gain = gain
    } catch {
      this.ctx = null // no sound in this browser
    }
  }

  private apply() {
    if (!this.ctx || !this.gain) return
    const want = this.on && !this.muted
    if (want && this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {})
    this.gain.gain.setTargetAtTime(want ? LOUD : 0, this.ctx.currentTime, want ? 0.35 : 0.5)
  }

  /** For the checks: is it sounding? */
  get sounding() {
    return !!this.ctx && this.on && !this.muted
  }

  dispose() {
    void this.ctx?.close().catch(() => {})
    this.ctx = this.gain = null
  }
}
