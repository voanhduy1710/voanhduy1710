'use client'

import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useState, type RefObject } from 'react'
import * as THREE from 'three'
import { fovFor, homeStop, panelOffset, placeView, shelfShows, STOPS, stopPosition, type PanelId } from '@/lib/desk/stops'

/** `stroke`: the finger went down on the cat. `near`: the camera has all but arrived. `shelf`: the bookshelf is in the view the camera is going to. `stay`: a dragged view stays where it was left (touch); otherwise it eases back when the button is released. */
export type Look = { yaw: number; pitch: number; stay: boolean; down: boolean; x: number; y: number; moved: number; x0: number; y0: number; px: number; py: number; near: boolean; stroke: boolean; shelf: boolean }

export const newLook = (): Look => ({ yaw: 0, pitch: 0, stay: false, down: false, x: 0, y: 0, moved: 0, x0: 0, y0: 0, px: 0, py: 0, near: false, stroke: false, shelf: false })

/** How far the view can slide on tall screens (metres, x of the middle of the screen). */
const SLIDE = [-1.65, 1.6] as const

/** Eases the camera between stops, adds drag-to-look and a slight parallax that follows the mouse. */
class Rig {
  private readonly pos = new THREE.Vector3()
  private readonly look = new THREE.Vector3()
  private readonly goal = new THREE.Vector3()
  private readonly goalLook = new THREE.Vector3()
  private readonly dir = new THREE.Vector3()
  private readonly right = new THREE.Vector3()
  private readonly up = new THREE.Vector3(0, 1, 0)
  private off = { x: 0, y: 0 }
  private par = { x: 0, y: 0 }
  private fov = 0
  private slide = 0
  private started = false
  /** Speed ramp, so a flight starts softly. */
  private ease = 1
  private last = ''

  update(cam: THREE.PerspectiveCamera, W: number, H: number, dt: number, active: PanelId | null, place: number, panel: { side: number; bottom: number; top: number; header: number }, d: Look, still: boolean): boolean {
    const step = Math.min(dt, 0.05)
    const fov = fovFor(W / H)
    const off = panelOffset(W, H, panel)
    const stop = place >= 0 ? placeView(place, fov, off.freeW, off.freeH, panel.top / H, panel.header / H) : active ? STOPS[active] : homeStop(W / H)
    this.goal.set(...stopPosition(stop, fov, off.freeW, off.freeH))
    this.goalLook.set(...stop.look)
    d.shelf = shelfShows(stop, fov, off, H, Math.max(panel.top, panel.header))
    const at = `${active}${place}`
    if (at !== this.last) {
      this.last = at
      this.ease = 0
      d.stay = false
    }
    this.ease = Math.min(1, this.ease + step * 1.6)
    const jump = still || !this.started
    const k = jump ? 1 : 1 - Math.exp(-step * 3.4 * this.ease)
    this.started = true
    this.pos.lerp(this.goal, k)
    this.look.lerp(this.goalLook, k)
    this.off.x += (off.x - this.off.x) * k
    this.off.y += (off.y - this.off.y) * k
    this.fov = jump ? fov : this.fov + (fov - this.fov) * k
    if (active === 'about') d.yaw = d.pitch = 0 // the live editor stands on the screen: dragging beside it does not turn the view
    if (!d.down && !d.stay) {
      const back = still ? 1 : 1 - Math.exp(-step * 1.8)
      d.yaw -= d.yaw * back
      d.pitch -= d.pitch * back
    }
    const pk = still ? 1 : 1 - Math.exp(-step * 2.2)
    // The live editor lies on the screen: there the view does not follow the mouse.
    const amount = still || active === 'about' ? 0 : active ? 0.25 : 1
    this.par.x += (d.px * amount - this.par.x) * pk
    this.par.y += (d.py * amount - this.par.y) * pk

    this.dir.subVectors(this.look, this.pos)
    const dist = this.dir.length()
    this.right.crossVectors(this.dir, this.up).normalize()
    // On tall screens dragging slides the camera along the desk (from the window to the certificates) instead of turning it.
    let slide = 0
    const slides = W < H && !active
    if (slides) {
      slide = THREE.MathUtils.clamp(-d.yaw * dist, SLIDE[0] - this.look.x, SLIDE[1] - this.look.x)
      d.yaw = -slide / dist
    }
    this.slide += (slide - this.slide) * (still || d.down ? 1 : k)
    cam.position.copy(this.pos).addScaledVector(this.right, this.par.x * dist * 0.012)
    cam.position.x += this.slide
    cam.position.y += this.par.y * dist * 0.008
    this.dir.subVectors(this.look, cam.position)
    this.dir.x += this.slide
    this.dir.normalize()
    if (!slides) this.dir.applyAxisAngle(this.up, d.yaw)
    this.right.crossVectors(this.dir, this.up).normalize()
    this.dir.applyAxisAngle(this.right, d.pitch)
    this.goalLook.copy(cam.position).add(this.dir)
    cam.lookAt(this.goalLook)
    cam.fov = this.fov
    if (Math.abs(this.off.x) > 0.5 || Math.abs(this.off.y) > 0.5) cam.setViewOffset(W, H, this.off.x, this.off.y, W, H)
    else if (cam.view?.enabled) cam.clearViewOffset()
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    d.near = this.pos.distanceToSquared(this.goal) < 1e-4
    return this.pos.distanceToSquared(this.goal) > 1e-7 || Math.abs(slide - this.slide) > 1e-4 || (!d.stay && Math.abs(d.yaw) + Math.abs(d.pitch) > 1e-4)
  }
}

/** `place`: which of the four close-ups on the wall is open (lib/desk/places.ts, -1: none). */
export function CameraRig({ active, place, panel, still, look }: { active: PanelId | null; place: number; panel: { side: number; bottom: number; top: number; header: number }; still: boolean; look: RefObject<Look> }) {
  const [rig] = useState(() => new Rig())
  const invalidate = useThree((s) => s.invalidate)
  // With reduced motion frames are drawn on demand: ask for one whenever the goal changes.
  useEffect(() => invalidate(), [active, place, panel, invalidate])
  useFrame(({ camera, size }, dt) => {
    if (rig.update(camera as THREE.PerspectiveCamera, size.width, size.height, dt, active, place, panel, look.current, still)) invalidate()
  }, -2)
  return null
}
