import * as THREE from 'three'

const COUNT = 10
const LIFE = 1.9

function heart() {
  const c = document.createElement('canvas')
  c.width = c.height = 96
  const ctx = c.getContext('2d') as CanvasRenderingContext2D
  ctx.translate(48, 52)
  ctx.beginPath()
  ctx.moveTo(0, 32)
  ctx.bezierCurveTo(-14, 20, -38, 6, -36, -14)
  ctx.bezierCurveTo(-34, -34, -10, -38, 0, -18)
  ctx.bezierCurveTo(10, -38, 34, -34, 36, -14)
  ctx.bezierCurveTo(38, 6, 14, 20, 0, 32)
  ctx.closePath()
  const g = ctx.createLinearGradient(0, -36, 0, 32)
  g.addColorStop(0, '#ff8fa3')
  g.addColorStop(1, '#f0486b')
  ctx.shadowColor = 'rgba(255,120,140,0.7)'
  ctx.shadowBlur = 9
  ctx.fillStyle = g
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  ctx.beginPath()
  ctx.ellipse(-17, -17, 6, 9, 0.6, 0, Math.PI * 2)
  ctx.fill()
  return c
}

type Heart = { mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; age: number; from: THREE.Vector3; drift: number }

/** Small hearts that rise from the cat and fade. With reduced motion they stay where they are and only fade. */
export class Hearts {
  readonly root = new THREE.Group()
  private readonly map = new THREE.CanvasTexture(heart())
  private readonly geo = new THREE.PlaneGeometry(1, 1)
  private readonly pool: Heart[]
  private turn = 0

  constructor() {
    this.map.colorSpace = THREE.SRGBColorSpace
    this.pool = Array.from({ length: COUNT }, () => {
      const mesh = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ map: this.map, transparent: true, depthWrite: false, toneMapped: false }))
      mesh.visible = false
      mesh.renderOrder = 6
      this.root.add(mesh)
      return { mesh, age: LIFE, from: new THREE.Vector3(), drift: 0 }
    })
  }

  add(at: THREE.Vector3) {
    const h = this.pool.find((p) => p.age >= LIFE)
    if (!h) return
    this.turn++
    h.age = 0
    h.drift = Math.sin(this.turn * 2.4)
    h.from.copy(at)
    h.from.x += h.drift * 0.045
  }

  step(dt: number, camera: THREE.Camera, still: boolean): boolean {
    let busy = false
    for (const h of this.pool) {
      if (h.age >= LIFE) continue
      h.age += dt
      const t = Math.min(1, h.age / LIFE)
      h.mesh.visible = t < 1
      busy = true
      const rise = still ? 0.05 : 1 - (1 - t) * (1 - t)
      h.mesh.position.set(h.from.x + (still ? 0 : Math.sin(t * 5 + h.drift * 3) * 0.012), h.from.y + 0.02 + rise * 0.15, h.from.z + 0.02)
      h.mesh.scale.setScalar(0.03 * (still ? 1 : 0.5 + 0.5 * Math.min(1, t * 5)) * (1 + 0.25 * h.drift))
      h.mesh.quaternion.copy(camera.quaternion)
      h.mesh.material.opacity = Math.min(1, t * 6) * Math.min(1, (1 - t) * 2.4)
    }
    return busy
  }

  dispose() {
    this.geo.dispose()
    this.map.dispose()
    for (const h of this.pool) h.mesh.material.dispose()
  }
}
