import * as THREE from 'three'
import { CERT_FRAMES, type DeskCert, type DeskData } from '@/lib/desk/data'
import type { DeskPipeline } from '@/lib/desk/pipelines'
import type { Quality } from '@/lib/desk/quality'
import { SKILL_LOGOS, SKILL_SHEET } from '@/lib/desk/icons'
import { ballX, DOLL, MARK_SIZE, mugMarks, mugPoint } from '@/lib/desk/layout3d'
import { caretAt, codeLength, introCode, SCREEN_H, SCREEN_W, typedSlice } from '@/lib/desk/screens'
import type { DeskStrings } from '@/lib/desk/strings'
import { flagSrc } from '@/lib/flags'
import { branchLift, viewPlate, type ViewId } from '@/lib/desk/views'
import { paintCaret, paintCode, paintWindow } from '../editorPaint'
import { hostOf, paintCertificate, paintCv, paintDemos, paintLabel, paintLanguages, paintMarks, paintProgress, paintSources, type PaperCell } from '../screenPaint'
import { loadImage, type BakedName, type DeskAssets } from './assets'
import { LANGUAGES, SHELF_WALL } from '../pins'
import { CatModel } from './cat'
import { Hearts } from './hearts'
import { META } from './meta'
import { disp, glassMaterial, glowMaterial, skillMaterial, steamMaterial, tubeMaterial } from './shaders'

const TINT = { amber: '#ffa62b', teal: '#2ee6c6' } as const
/** Seconds a new view takes to fade in. */
const FADE = 0.8
const SHELF_FADE = 0.7
/** The steps of a pipeline sit a little below the middle of its plate, under the title. */
const PIPE_ROW = -0.02
const LEAVES = { x: -1.62, y: 1.92, z: -1.35, w: 2.0, h: 1.5 }

/** Samples the picture a little finer than the default, which keeps small text on the screens and papers readable. */
function crisp(m: THREE.MeshBasicMaterial, bias: number) {
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `diffuseColor *= texture2D( map, vMapUv, ${bias.toFixed(2)} );`)
  }
  m.customProgramCacheKey = () => `crisp${bias}`
  return m
}

/** A picture standing in the scene. `bleed` grows it past its edges (the edge pixels repeat); `mirror` flips it left to right. */
function plate(map: THREE.Texture, r: { x: number; y: number; z: number; w: number; h: number }, o: { cutout?: boolean; bleed?: number; mirror?: boolean }) {
  const k = 1 + (o.bleed ?? 0) * 2
  const geo = new THREE.PlaneGeometry(r.w * k, r.h * k)
  const uv = geo.attributes.uv
  for (let i = 0; i < uv.count; i++) {
    const u = (uv.getX(i) - 0.5) * k
    uv.setXY(i, 0.5 + (o.mirror ? -u : u), 0.5 + (uv.getY(i) - 0.5) * k)
  }
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, toneMapped: false, transparent: !!o.cutout, depthWrite: !o.cutout }))
  m.position.set(r.x, r.y, r.z)
  return m
}

/** A glass light on the wall; `place` is the close-up it belongs to (lib/desk/places.ts). */
type Ball = { x: number; y: number; z: number; r: number; cell: number; tint: THREE.Vector3; place: number }

export type WorldOptions = { data: DeskData; strings: DeskStrings; certs: DeskCert[]; quality: Quality; reducedMotion: boolean }

type Screen = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; texture: THREE.CanvasTexture }

/** For `markWall`: all four places at once. */
export const WHOLE_WALL = -2

/**
 * Everything drawn in the desk scene. The room and its objects are geometry with light baked into textures (unlit
 * materials, one draw call each); this class adds what moves: the two live screens, the skill lights, the
 * view outside, steam and the cat (scene/cat.ts). Plain three.js on purpose: React only mounts `root` and calls `update` once per frame.
 */
export class DeskWorld {
  readonly root = new THREE.Group()
  /** Screen meshes, for click hit tests. */
  readonly screens: { left: THREE.Mesh; right: THREE.Mesh }
  private readonly disposables: { dispose(): void }[] = []
  /** The pictures on the materials, with the version of each that the graphics chip has (see `upload`). */
  private readonly sent = new Map<THREE.Texture, number>()
  private readonly tubes: THREE.ShaderMaterial[] = []
  private skillGlass?: THREE.ShaderMaterial
  /** The flags on it are pictures and are there a moment later: it is painted again then. */
  private flagsToCome = false
  private languagePlate?: THREE.ShaderMaterial
  /** Small lettering for the close-ups: the names under the skills, and the steps of the pipelines. */
  private readonly toolNames = new THREE.Group()
  private readonly stepNames = new THREE.Group()
  private readonly plates: THREE.ShaderMaterial[] = []
  /** The bookshelf and its shadow on the wall. */
  private readonly shelf = new THREE.Group()
  private shelfShown = -1
  /** The doll and its shadow on the desk. */
  private readonly doll = new THREE.Group()
  private dollShown = -1
  readonly cat: CatModel
  private readonly hearts: Hearts
  private readonly corners: THREE.Vector3[]
  private readonly corner = new THREE.Vector3()
  private readonly crown = new THREE.Vector3()
  /** The view outside; while a new one fades in, `next` hangs just in front of it. */
  private view: THREE.Mesh
  private next: THREE.Mesh | null = null
  /** The branch outside; `lift` is where it is going for the view shown. */
  private readonly branch = new THREE.Group()
  private lift = 0
  private readonly steam = steamMaterial()
  private readonly billboards: THREE.Object3D[] = []
  private readonly left: Screen
  private readonly right: Screen
  private readonly code
  private readonly codeTotal: number
  private readonly caret: THREE.Mesh
  private typed = 0
  private painted = -1
  private paintClock = 0
  private hover = -1
  private images: (HTMLImageElement | undefined)[] = []
  private time = 0
  private dead = false
  private still: boolean

  constructor(
    private readonly assets: DeskAssets,
    private readonly opts: WorldOptions,
  ) {
    this.code = introCode(opts.data)
    this.codeTotal = codeLength(this.code)
    this.left = this.makeScreen()
    paintWindow(this.left.ctx, assets.editorIcons, opts.data)
    this.view = this.hangView(assets.view.map, assets.view.id)
    this.right = this.makeScreen()
    this.still = opts.reducedMotion
    if (this.still) this.typed = this.codeTotal

    this.addBaked()
    this.addOutside()
    this.screens = { left: this.addScreen('screen_left', this.left), right: this.addScreen('screen_right', this.right) }
    this.corners = [this.onScreen(this.screens.left, 0, 0, 0), this.onScreen(this.screens.left, 1, 0, 0)]
    this.caret = this.addCaret()
    this.addPaper()
    this.cat = this.keep(new CatModel(assets.cat, opts.quality.tier))
    this.hearts = this.keep(new Hearts())
    this.root.add(this.cat.root, this.hearts.root)
    this.addWallLights()
    this.addLanguages()
    this.addMugMarks()
    this.addSteam()
    this.addDoll()
    this.addGlow(META.bulb, 0.62, '#ffb65c', 0.42, 2.6)
    this.paintLeft()
    this.paintRight()
    void this.loadDemoImages()
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      const m = o.material as THREE.Material & Partial<Pick<THREE.MeshBasicMaterial, 'map'> & Pick<THREE.ShaderMaterial, 'uniforms'>>
      for (const t of [m.map, ...Object.values(m.uniforms ?? {}).map((u) => u.value as unknown)]) if (t instanceof THREE.Texture) this.sent.set(t, -1)
    })
  }

  /**
   * Sends the pictures that changed to the graphics chip. To be called before a frame is drawn: left alone, three.js sends a
   * picture at the moment it draws with it. Phones draw in tiles, and an upload in the middle of a frame makes them put the
   * half-drawn one away and lose the depth of its antialiasing; what is drawn next can then vanish behind something just under it.
   * So the CV went dark for single frames, about ten times a second, for as long as the left monitor was typing.
   */
  upload(gl: THREE.WebGLRenderer) {
    for (const [t, version] of this.sent) {
      if (version === t.version) continue
      this.sent.set(t, t.version)
      gl.initTexture(t)
    }
  }

  // ------------------------------------------------------------ building

  private keep<T extends { dispose(): void }>(d: T): T {
    this.disposables.push(d)
    return d
  }

  private bakedMaterial(name: BakedName) {
    return this.keep(new THREE.MeshBasicMaterial({ map: this.assets.baked[name], toneMapped: false, dithering: name === 'wall', side: name === 'plant' ? THREE.DoubleSide : THREE.FrontSide }))
  }

  private part(name: string, material: THREE.Material): THREE.Mesh | null {
    const p = this.assets.parts.get(name)
    if (!p) return null
    const m = new THREE.Mesh(p.geometry, material)
    m.applyMatrix4(p.matrix)
    m.name = name
    this.keep(p.geometry)
    return m
  }

  private addBaked() {
    for (const name of ['desk', 'props', 'props2', 'shade', 'plant', 'room', 'floor', 'wall'] as const) {
      const m = this.part(name, this.bakedMaterial(name))
      if (m) this.root.add(m)
    }
    const { map, wall } = this.assets.shelf
    const books = this.part('shelf', this.keep(new THREE.MeshBasicMaterial({ map, toneMapped: false, side: THREE.DoubleSide, transparent: true })))
    if (books) this.shelf.add(this.keepMesh(plate(wall, SHELF_WALL, { cutout: true })), books)
    this.root.add(this.shelf)
  }

  private addOutside() {
    this.root.add(this.view)
    const leaves = this.assets.leaves
    this.lift = this.branch.position.y = branchLift(this.assets.view.id)
    this.root.add(this.branch)
    this.branch.add(this.keepMesh(plate(leaves, LEAVES, { cutout: true })))
    // Mirrored at its left edge, where the branch leaves the picture: the window's own close-up looks past it.
    this.branch.add(this.keepMesh(plate(leaves, { ...LEAVES, x: LEAVES.x - LEAVES.w }, { cutout: true, mirror: true })))
  }

  private keepMesh(m: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>) {
    this.keep(m.geometry)
    this.keep(m.material)
    return m
  }

  private hangView(map: THREE.Texture, id: ViewId) {
    const m = plate(map, viewPlate(id), { bleed: 0.25 })
    m.name = `view:${id}`
    return m
  }

  private dropView(m: THREE.Mesh) {
    this.root.remove(m)
    const mat = m.material as THREE.MeshBasicMaterial
    mat.map?.dispose()
    // The picture that belongs to the assets stays usable: React may build the scene a second time from them.
    if (mat.map !== this.assets.view.map) (mat.map?.image as ImageBitmap | undefined)?.close?.()
    if (mat.map) this.sent.delete(mat.map)
    mat.dispose()
    m.geometry.dispose()
  }

  /** Hangs another view outside: with a soft fade, or at once. It takes the place of the old one in the assets, whose picture is released. */
  showView(map: THREE.Texture, id: ViewId, fade: boolean) {
    this.assets.view = { id, map }
    if (this.next) {
      // Chosen again before the last fade ended: that one counts as shown.
      this.dropView(this.view)
      this.view = this.next
      this.settle(this.view)
      this.next = null
    }
    const m = this.hangView(map, id)
    this.root.add(m)
    this.lift = branchLift(id)
    if (!fade) {
      this.branch.position.y = this.lift
      this.dropView(this.view)
      this.view = m
      return
    }
    const mat = m.material as THREE.MeshBasicMaterial
    mat.transparent = true
    mat.opacity = 0
    m.position.z += 0.02
    this.next = m
  }

  private settle(m: THREE.Mesh) {
    const mat = m.material as THREE.MeshBasicMaterial
    mat.opacity = 1
    mat.transparent = false
    mat.needsUpdate = true
  }

  private makeScreen(): Screen {
    const canvas = document.createElement('canvas')
    canvas.width = SCREEN_W
    canvas.height = SCREEN_H
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) throw new Error('2D canvas unavailable')
    const texture = this.keep(new THREE.CanvasTexture(canvas))
    texture.flipY = false
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = this.opts.quality.tier === 'low' ? 2 : 8
    return { canvas, ctx, texture }
  }

  private addScreen(name: string, s: Screen): THREE.Mesh {
    const m = this.part(name, this.keep(crisp(new THREE.MeshBasicMaterial({ map: s.texture, toneMapped: false, color: '#f6f6f6' }), -0.8)))
    if (!m) throw new Error(`missing ${name}`)
    this.root.add(m)
    return m
  }

  /** The blinking caret is its own tiny mesh, so blinking does not re-upload the whole screen texture. */
  private addCaret() {
    const { x, y, w, h } = caretAt(this.code)
    const corner = (px: number, py: number) => this.onScreen(this.screens.left, px / SCREEN_W, py / SCREEN_H, 0.0015)
    const g = this.keep(new THREE.BufferGeometry().setFromPoints([corner(x, y), corner(x, y + h), corner(x + w, y + h), corner(x + w, y)]))
    g.setIndex([0, 1, 2, 0, 2, 3])
    const m = new THREE.Mesh(g, this.keep(new THREE.MeshBasicMaterial({ color: '#aeafad', toneMapped: false, side: THREE.DoubleSide })))
    m.visible = false
    this.root.add(m)
    return m
  }

  /** World point on a screen quad at (u, v) from its top left corner, `lift` metres in front. */
  private onScreen(mesh: THREE.Mesh, u: number, v: number, lift: number) {
    const g = mesh.geometry
    const at = (cu: number, cv: number) => {
      const uv = g.attributes.uv
      for (let i = 0; i < uv.count; i++) if (Math.abs(uv.getX(i) - cu) < 0.01 && Math.abs(uv.getY(i) - cv) < 0.01) return new THREE.Vector3().fromBufferAttribute(g.attributes.position, i).applyMatrix4(mesh.matrix)
      return new THREE.Vector3()
    }
    const o = at(0, 0)
    const ex = at(1, 0).sub(o)
    const ey = at(0, 1).sub(o)
    const n = new THREE.Vector3().crossVectors(ey, ex).normalize()
    return o.addScaledVector(ex, u).addScaledVector(ey, v).addScaledVector(n, lift)
  }

  /** The left screen on the page (pixels): its top left corner and its width. From the About stop it is a plain rectangle. */
  screenBox(camera: THREE.Camera, w: number, h: number) {
    const [a, b] = this.corners.map((c) => this.corner.copy(c).project(camera).clone())
    return { x: (a.x * 0.5 + 0.5) * w, y: (0.5 - a.y * 0.5) * h, w: ((b.x - a.x) * w) / 2 }
  }

  private addPaper() {
    const light = this.assets.paperLight
    const k = this.opts.quality.tier === 'low' ? 1 : 2
    const canvas = document.createElement('canvas')
    canvas.width = light.width * k
    canvas.height = light.height * k
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) return
    const texture = this.keep(new THREE.CanvasTexture(canvas))
    texture.flipY = false
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 8
    const cells = META.paperCells.map<PaperCell>((c) => {
      const xs = c.map((p) => p[0])
      const ys = c.map((p) => p[1])
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
      return { x: x0 * canvas.width, y: (1 - y1) * canvas.height, w: (x1 - x0) * canvas.width, h: (y1 - y0) * canvas.height }
    })
    const imgs: (HTMLImageElement | undefined)[] = []
    const { certs } = this.opts
    const paint = () => {
      ctx.globalCompositeOperation = 'source-over'
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      paintCv(ctx, cells[0], this.opts.data)
      cells.slice(1).forEach((c, i) => {
        if (imgs[i]) paintCertificate(ctx, c, META.certs[i].aspect, imgs[i])
        else if (certs[i] && !certs[i].completed) paintProgress(ctx, c, META.certs[i].aspect, certs[i])
      })
      ctx.globalCompositeOperation = 'multiply'
      ctx.drawImage(light, 0, 0, canvas.width, canvas.height)
      texture.needsUpdate = true
    }
    paint()
    // The sheets under the CV are only 0.15 mm below it. The offset (one pixel's slope) keeps it in front of them also where a phone has
    // lost the exact depth inside a pixel (see `upload`).
    const mat = this.keep(crisp(new THREE.MeshBasicMaterial({ map: texture, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }), -0.6))
    const cv = this.part('cv', mat)
    if (cv) this.root.add(cv)
    for (let i = 0; i < CERT_FRAMES; i++) {
      const m = this.part(`cert_${i}`, mat)
      if (m) this.root.add(m)
    }
    void Promise.all(certs.map((c, i) => (c.thumb ? loadImage(c.thumb).then((img) => void (imgs[i] = img), () => {}) : null))).then(() => {
      if (!this.dead) paint()
    })
  }

  /**
   * The lights on the wall. Skills: one group per row of the README's skills table, a glass ball per tool with a logo, side by
   * side. Below them the two example pipelines, each on its own glass plate, where light runs from step to step. The wall's own
   * light was baked for the same places (META.skills, META.pipes).
   */
  private addWallLights() {
    const { data } = this.opts
    const { z, r, pitch, rows } = META.skills
    const groups = data.skills.slice(0, rows.length)
    const balls: Ball[] = []
    groups.forEach((g, gi) => {
      const [x, y, tone] = rows[gi]
      const n = g.logos.length
      if (n) this.addWallGlow(x, y, z - 0.03, n * pitch + 0.42, 0.5, TINT[tone], 0.24)
      g.logos.forEach((l, k) => {
        const bx = ballX(x, k, n, pitch)
        balls.push({ x: bx, y, z, r, cell: l.cell, tint: disp(TINT[tone]), place: gi % 2 })
        // Long names take two lines, so all of them have the same size.
        const cut = l.name.length > 11 ? l.name.indexOf(' ') : -1
        const name = cut > 0 ? `${l.name.slice(0, cut)}\n${l.name.slice(cut + 1)}` : l.name
        const h = cut > 0 ? 0.0693 : 0.04
        this.toolNames.add(this.wallLabel(name, bx, y - r - 0.009 - h / 2, h, pitch - 0.004, '#e9dcc4'))
      })
      this.root.add(this.wallLabel(g.category, x, y + r + 0.048, 0.07, 5 * pitch))
    })
    data.pipelines.slice(0, META.pipes.plates.length).forEach((p, i) => balls.push(...this.addPipeline(p, i)))
    if (!balls.length) return
    const ball = this.keep(new THREE.SphereGeometry(1, 40, 28))
    const glass = this.keep(skillMaterial(this.assets.skillLogos, SKILL_SHEET.cols, SKILL_SHEET.rows))
    this.skillGlass = glass
    const mesh = this.keep(new THREE.InstancedMesh(ball, glass, balls.length))
    const cell = new Float32Array(balls.length * 2)
    const tint = new Float32Array(balls.length * 3)
    const place = new Float32Array(balls.map((b) => b.place))
    const at = new THREE.Matrix4()
    balls.forEach((b, i) => {
      mesh.setMatrixAt(i, at.makeScale(b.r, b.r, b.r).setPosition(b.x, b.y, b.z))
      cell.set(b.cell < 0 ? [-1, 0] : [b.cell % SKILL_SHEET.cols, Math.floor(b.cell / SKILL_SHEET.cols)], i * 2)
      tint.set([b.tint.x, b.tint.y, b.tint.z], i * 3)
    })
    ball.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2))
    ball.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3))
    ball.setAttribute('aPlace', new THREE.InstancedBufferAttribute(place, 1))
    mesh.renderOrder = 3
    mesh.frustumCulled = false
    this.root.add(mesh, this.toolNames, this.stepNames)
    this.setCloseUp(-1)
  }

  private addWallGlow(x: number, y: number, z: number, w: number, h: number, color: string, power: number) {
    const glow = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(w, h)), this.keep(glowMaterial(color, power, 1.7)))
    glow.position.set(x, y, z)
    glow.renderOrder = 1
    this.root.add(glow)
  }

  /** One example pipeline: the plate, its title, the steps, and between them glass tubes with running light and an arrowhead. Returns its lights. */
  private addPipeline(p: DeskPipeline, i: number) {
    const { z, w, h, r, plates, tiles } = META.pipes
    const [x, y] = plates[i]
    const row = y + PIPE_ROW
    const glass = this.keep(glassMaterial(w, h, 0.045))
    const plate = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(w, h)), glass)
    plate.position.set(x, y, z)
    plate.renderOrder = 1
    this.plates.push(glass)
    this.root.add(plate, this.wallLabel(p.title, x, y + h / 2 - 0.042, 0.056, w - 0.1))
    const balls: Ball[] = []
    const [cardW, cardH] = [0.152, 0.152]
    const half = p.steps.map((s) => (s.names ? cardW / 2 : r))
    p.steps.forEach((s, k) => {
      const at = x + tiles[i][k]
      const color = TINT[k < 2 ? 'amber' : 'teal']
      if (s.names) {
        const map = this.keep(new THREE.CanvasTexture(paintSources(s.names, cardW / cardH)))
        map.colorSpace = THREE.SRGBColorSpace
        map.anisotropy = 4
        const card = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(cardW, cardH)), this.keep(new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false })))
        card.position.set(at, row - 0.016, z + 0.012)
        card.renderOrder = 3
        this.root.add(card)
      } else {
        balls.push({ x: at, y: row, z: z + 0.012, r, cell: (SKILL_LOGOS as readonly string[]).indexOf(s.logo ?? ''), tint: disp(color), place: 2 + i })
        this.addWallGlow(at, row, z + 0.004, r * 5, r * 5, color, 0.3)
        this.stepNames.add(this.wallLabel(s.label, at, row - r - 0.026, 0.036, 0.2, '#f0e4cd'))
      }
      const to = p.steps[k + 1] ? x + tiles[i][k + 1] - half[k + 1] - 0.03 : null
      if (to === null) return
      const from = at + half[k] + 0.012
      const next = TINT[k + 1 < 2 ? 'amber' : 'teal']
      const m = this.keep(tubeMaterial({ from: color, to: next, length: to - from, radius: 0.0085, spacing: 0.045, speed: 0.05, phase: k * 0.013 }))
      this.tubes.push(m)
      const line = new THREE.LineCurve3(new THREE.Vector3(from, row, z + 0.012), new THREE.Vector3(to, row, z + 0.012))
      const tube = new THREE.Mesh(this.keep(new THREE.TubeGeometry(line, 1, 0.0085, 12, false)), m)
      const head = new THREE.Mesh(this.keep(new THREE.ConeGeometry(0.0145, 0.026, 24)), this.keep(new THREE.MeshBasicMaterial({ color: next, toneMapped: false })))
      head.rotation.z = -Math.PI / 2
      head.position.set(to + 0.011, row, z + 0.012)
      tube.renderOrder = head.renderOrder = 2
      this.root.add(tube, head)
    })
    return balls
  }

  /** The languages on a glass plate of their own, under the certificates: a line for each, its level beside it. Live light only, so nothing is baked for it. */
  private addLanguages() {
    const { data, strings } = this.opts
    const list = data.languages
    if (!list.length) return
    const { x, y, z, w, h } = LANGUAGES
    const glass = this.keep(glassMaterial(w, h, 0.04))
    const plate = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(w, h)), glass)
    plate.position.set(x, y, z)
    plate.renderOrder = 1
    this.languagePlate = glass
    this.addWallGlow(x, y, z - 0.004, w * 1.5, h * 1.9, TINT.amber, 0.1)
    const paint = (flags?: (HTMLImageElement | undefined)[]) => paintLanguages(strings.panelTitles.languages, list, w / h, flags)
    const map = this.keep(new THREE.CanvasTexture(paint()))
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 8
    const text = new THREE.Mesh(plate.geometry, this.keep(crisp(new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }), -0.8)))
    text.position.set(x, y, z + 0.006)
    text.renderOrder = 4
    this.root.add(plate, text)
    this.flagsToCome = true
    void Promise.all(list.map((l) => (l.flag ? loadImage(flagSrc(l.flag)).catch(() => undefined) : undefined))).then((flags) => {
      this.flagsToCome = false
      if (this.dead) return
      map.image = paint(flags)
      map.needsUpdate = true
    })
  }

  /** Lights up the edge of the languages' plate. */
  markLanguages(on: number) {
    if (this.languagePlate) this.languagePlate.uniforms.uLit.value = on
  }

  /** Lights up the four places on the wall: the open pipeline's plate, and the place under the pointer or the focus (or `WHOLE_WALL`). */
  markWall(open: number, lit: number) {
    if (this.skillGlass) this.skillGlass.uniforms.uPlace.value = lit === open ? -1 : lit
    this.plates.forEach((m, i) => (m.uniforms.uLit.value = i + 2 === open ? 1 : i + 2 === lit || lit === WHOLE_WALL ? 0.6 : 0))
  }

  /** Lettering on the wall, `h` high at most and no wider than `max`. */
  private wallLabel(text: string, x: number, y: number, h: number, max: number, color?: string) {
    const { canvas, aspect } = paintLabel(text, color)
    const map = this.keep(new THREE.CanvasTexture(canvas))
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 4
    const w = Math.min(h * aspect, max)
    const m = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(w, w / aspect)), this.keep(new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false })))
    m.position.set(x, y, META.skills.z + 0.01)
    m.renderOrder = 4
    return m
  }

  /** The small names belong to the open place (-1: none); from further away, or cut off above a pipeline, they would only be noise. */
  setCloseUp(place: number) {
    this.toolNames.visible = place === 0 || place === 1
    this.stepNames.visible = place > 1
  }

  /** The contact logos, printed on the mug: patches that follow its curve, dark ink that lets the baked glaze show around it. */
  private addMugMarks() {
    const ids = this.opts.data.channels.map((c) => c.id)
    if (!ids.length) return
    const map = this.keep(new THREE.CanvasTexture(paintMarks(ids)))
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 8
    const pos: number[] = []
    const uv: number[] = []
    const index: number[] = []
    const [nx, half] = [10, MARK_SIZE / 2]
    mugMarks(ids.length).forEach((m, i) => {
      const base = pos.length / 3
      const spread = half / 0.104
      for (let k = 0; k <= nx; k++) {
        for (const up of [1, -1]) {
          pos.push(...mugPoint(m.angle + (k / nx - 0.5) * 2 * spread, m.y + up * half, 0.0009))
          uv.push((i + k / nx) / ids.length, up > 0 ? 1 : 0)
        }
      }
      for (let k = 0; k < nx; k++) index.push(base + k * 2, base + k * 2 + 1, base + k * 2 + 2, base + k * 2 + 2, base + k * 2 + 1, base + k * 2 + 3)
    })
    const g = this.keep(new THREE.BufferGeometry())
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(index)
    const m = new THREE.Mesh(g, this.keep(new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.93, depthWrite: false, toneMapped: false })))
    m.renderOrder = 2
    this.root.add(m)
  }

  private addSteam() {
    this.keep(this.steam)
    const m = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(0.26, 0.42)), this.steam)
    const [x, y, z] = META.steam
    m.position.set(x, y + 0.23, z)
    m.renderOrder = 4
    this.root.add(m)
    this.billboards.push(m)
  }

  /**
   * The doll, last of all and without a depth test: nothing on the desk ever stands in front of it, and so a phone that loses the exact depth
   * (see `upload`) cannot make it or its shadow flicker. Only a picture: it catches no clicks (DeskScene.tsx has the boxes that do).
   */
  private addDoll() {
    const { x, y, z, w, h } = DOLL
    const canvas = document.createElement('canvas')
    canvas.width = 128
    canvas.height = 64
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    // Close under the feet, and a wider one away from the lamp.
    for (const [cx, rx, ry, dark] of [[68, 60, 31, 0.9], [50, 42, 24, 1]]) {
      ctx.setTransform(rx, 0, 0, ry, cx, 32)
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
      for (const at of [0, 0.25, 0.5, 0.75, 1]) g.addColorStop(at, `rgba(18, 8, 4, ${dark * (1 - at * at * (3 - 2 * at))})`)
      ctx.fillStyle = g
      ctx.fillRect(-1, -1, 2, 2)
    }
    const shadow = this.keepMesh(plate(this.keep(new THREE.CanvasTexture(canvas)), { x: x + w * 0.2, y: y + 0.001, z: z - 0.01, w: w * 1.75, h: 0.135 }, { cutout: true }))
    shadow.rotation.x = -Math.PI / 2
    const figure = this.keepMesh(plate(this.assets.doll, { x, y: y + h / 2, z, w, h }, { cutout: true }))
    ;[shadow, figure].forEach((m, i) => {
      m.material.depthTest = false
      m.renderOrder = 5 + i
    })
    this.doll.add(shadow, figure)
    this.root.add(this.doll)
  }

  private addGlow([x, y, z]: readonly [number, number, number], size: number, color: string, power: number, falloff: number) {
    const m = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(size, size)), this.keep(glowMaterial(color, power, falloff)))
    m.position.set(x, y, z)
    m.renderOrder = 1
    this.root.add(m)
    this.billboards.push(m)
  }

  // ------------------------------------------------------------ screens

  private async loadDemoImages() {
    this.images = await Promise.all(this.opts.data.demos.map((d) => (d.thumb ? loadImage(d.thumb).catch(() => undefined) : undefined)))
    if (!this.dead) this.paintRight()
  }

  private paintLeft() {
    const chars = Math.floor(this.typed)
    if (chars === this.painted) return
    this.painted = chars
    paintCode(this.left.ctx, typedSlice(this.code, chars))
    if (chars < this.codeTotal) paintCaret(this.left.ctx, typedSlice(this.code, chars))
    this.left.texture.needsUpdate = true
  }

  private paintRight() {
    const { data, strings } = this.opts
    paintDemos(
      this.right.ctx,
      data.demos.map((d, i) => ({ title: d.title, host: hostOf(d.liveUrl), img: this.images[i] })),
      { heading: strings.screenProjects, open: strings.screenOpen, hover: this.hover },
    )
    this.right.texture.needsUpdate = true
  }

  /** Highlights a demo card on the right screen (-1 = none). Returns true when something changed. */
  setHover(i: number): boolean {
    if (i === this.hover) return false
    this.hover = i
    this.paintRight()
    return true
  }

  /** Reduced motion, also when the visitor switches it while the page is open. */
  setStill(on: boolean) {
    this.still = on
    if (!on || this.typed >= this.codeTotal) return
    this.typed = this.codeTotal
    this.paintLeft()
  }

  // ------------------------------------------------------------ per frame

  /** Fades a group in or out from `was` (-1: at once) and returns how much of it shows. */
  private fade(group: THREE.Group, was: number, on: boolean, dt: number) {
    const shown = this.still || was < 0 ? +on : THREE.MathUtils.clamp(was + (on ? dt : -dt) / SHELF_FADE, 0, 1)
    if (shown !== was) {
      group.visible = shown > 0
      for (const m of group.children) ((m as THREE.Mesh).material as THREE.Material).opacity = shown
    }
    return shown
  }

  /**
   * Returns true while something other than the idle loops still moves (used to keep drawing with reduced motion).
   * `shelf`: the bookshelf belongs in this view (lib/desk/stops.ts: `shelfShows`); it fades in and out. So does the `doll`.
   */
  update(dt: number, camera: THREE.Camera, shelf: boolean, doll: boolean): boolean {
    const still = this.still
    this.shelfShown = this.fade(this.shelf, this.shelfShown, shelf, dt)
    this.dollShown = this.fade(this.doll, this.dollShown, doll, dt)
    this.time += dt
    const t = still ? 0.4 : this.time
    for (const m of this.tubes) m.uniforms.uTime.value = t
    if (this.skillGlass) this.skillGlass.uniforms.uTime.value = t
    const up = this.branch.position
    up.y = still ? this.lift : up.y + THREE.MathUtils.clamp(this.lift - up.y, -dt * 0.7, dt * 0.7)
    if (this.next) {
      const mat = this.next.material as THREE.MeshBasicMaterial
      mat.opacity = still ? 1 : Math.min(1, mat.opacity + dt / FADE)
      if (mat.opacity >= 1) {
        this.dropView(this.view)
        this.view = this.next
        this.settle(this.view)
        this.next = null
      }
    }
    this.steam.uniforms.uTime.value = still ? 3 : t
    for (const b of this.billboards) b.quaternion.copy(camera.quaternion)

    // Typing: repaint about 10 times a second, not every frame (each repaint uploads the screen texture).
    if (this.typed < this.codeTotal) {
      this.typed = Math.min(this.codeTotal, this.typed + dt * 80)
      this.paintClock += dt
      if (this.paintClock > 1 / 10 || this.typed >= this.codeTotal) {
        this.paintClock = 0
        this.paintLeft()
      }
    }
    this.caret.visible = this.typed >= this.codeTotal && (still || Math.floor(this.time * 1.8) % 2 === 0)

    const catMoves = this.cat.step(dt, camera, still)
    while (this.cat.mood.hearts > 0) {
      this.cat.mood.hearts--
      this.hearts.add(this.cat.crown(this.crown))
    }
    const hearts = this.hearts.step(dt, camera, still)
    return this.flagsToCome || catMoves || hearts || this.typed < this.codeTotal || !!this.next || this.shelfShown !== +shelf || this.dollShown !== +doll
  }

  dispose() {
    this.dead = true
    for (const d of this.disposables) d.dispose()
    for (const t of [...Object.values(this.assets.baked), ...Object.values(this.assets.shelf)]) t.dispose()
    this.dropView(this.view)
    if (this.next) this.dropView(this.next)
    this.assets.leaves.dispose()
    this.assets.doll.dispose()
    this.assets.skillLogos.dispose()
  }
}
