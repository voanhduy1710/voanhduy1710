'use client'

import { useFrame } from '@react-three/fiber'
import { useState, type RefObject } from 'react'
import * as THREE from 'three'
import { GITHUB_PIN, PIN_AT, PIN_AT_TALL, SPOTS, type PinId } from '../pins'

/** On phones the window's label sits a little higher, clear of the first skill group's name. */
const WINDOW_LIFT = 30

/** Keeps the HTML labels over their objects and below the menu. Writes a style only when a label really moved. */
class PinPlacer {
  private readonly v = new THREE.Vector3()
  private readonly last = new Map<string, string>()

  update(host: HTMLElement | null, camera: THREE.Camera, w: number, h: number, top: number) {
    if (!host) return
    for (const el of Array.from(host.children) as HTMLElement[]) {
      const link = el.dataset.pin === GITHUB_PIN.id
      const id = el.dataset.pin as PinId
      const at = link ? GITHUB_PIN.at : ((w < h && PIN_AT_TALL[id]) || PIN_AT[id])
      if (!at) continue
      this.v.set(...at).project(camera)
      const x = (this.v.x * 0.5 + 0.5) * w
      const above = (0.5 - this.v.y * 0.5) * h - (id === 'window' && w < 768 ? WINDOW_LIFT : 0)
      // Short phones cut off the top of the wall: its labels then wait just below the menu, where they can be tapped.
      const y = Math.max(above, top + el.offsetHeight / 2 + 4)
      const half = el.offsetWidth / 2 + 6
      // Labels stay whole inside the view. One whose object is past the left or right edge waits at that edge with an arrow, unless it is
      // far away.
      const far = Math.max(-x, x - w) > w * 0.6
      const edge = x < half * 0.5 ? 'left' : x > w - half * 0.5 ? 'right' : ''
      // The GitHub label does not wait at the edge: its link is always in the menu.
      const gone = this.v.z > 1 || above < -h * 0.2 || y > h || far || (link && !!edge)
      const css = gone ? 'gone' : `${edge}translate3d(${Math.round(Math.min(Math.max(x, half), w - half))}px, ${Math.round(y)}px, 0) translate(-50%, -50%)`
      if (this.last.get(el.dataset.pin as string) === css) continue
      this.last.set(el.dataset.pin as string, css)
      el.style.visibility = gone ? 'hidden' : ''
      if (gone) continue
      el.style.transform = css.slice(edge.length)
      if (edge) el.dataset.edge = edge
      else delete el.dataset.edge
    }
  }
}

/** `top`: where the header ends (pixels). */
export function PinSync({ host, top }: { host: RefObject<HTMLElement | null>; top: number }) {
  const [placer] = useState(() => new PinPlacer())
  useFrame(({ camera, size }) => placer.update(host.current, camera, size.width, size.height, top))
  return null
}

/** Keeps the frames over the four places on the wall exactly on them (only there while the whole wall is on show). */
export function SpotSync({ host }: { host: RefObject<HTMLElement | null> }) {
  const [v] = useState(() => [new THREE.Vector3(), new THREE.Vector3()])
  useFrame(({ camera, size }) => {
    for (const el of Array.from(host.current?.children ?? []) as HTMLElement[]) {
      const { x, y, z, w, h } = SPOTS[Number(el.dataset.spot)]
      const [a, b] = v
      a.set(x - w / 2, y + h / 2, z).project(camera)
      b.set(x + w / 2, y - h / 2, z).project(camera)
      const [left, top] = [(a.x * 0.5 + 0.5) * size.width, (0.5 - a.y * 0.5) * size.height]
      const css = `left:${left.toFixed(1)}px;top:${top.toFixed(1)}px;width:${((b.x - a.x) * 0.5 * size.width).toFixed(1)}px;height:${((a.y - b.y) * 0.5 * size.height).toFixed(1)}px`
      if (el.getAttribute('style') !== css) el.setAttribute('style', css)
    }
  })
  return null
}
