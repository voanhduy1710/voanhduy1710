import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { EDITOR_SHEET, SKILL_SHEET } from '@/lib/desk/icons'
import type { Quality } from '@/lib/desk/quality'
import { DEFAULT_VIEW, viewTexture, type ViewId } from '@/lib/desk/views'
import type { CatFiles } from './cat'

/** Textures baked by scripts/desk-scene (one per group of objects; node names end in `__<texture>`). */
export const BAKED = ['wall', 'desk', 'floor', 'room', 'props', 'props2', 'plant', 'shade'] as const
export type BakedName = (typeof BAKED)[number]

/** The bookshelf over the skills (scripts/desk-scene/shelf.py): its own model and textures; `shelfwall` is the wall behind it, with its shadow and warm light. */
export type ShelfFiles = { map: THREE.Texture; wall: THREE.Texture }

export type DeskAssets = {
  /** Mesh parts by name, e.g. `cert_0`; `texture` is the baked texture they use. */
  parts: Map<string, { geometry: THREE.BufferGeometry; texture: string; matrix: THREE.Matrix4 }>
  baked: Record<BakedName, THREE.Texture>
  /** The view outside the window, and which one it is. */
  view: { id: ViewId; map: THREE.Texture }
  leaves: THREE.Texture
  /** Light falling on the CV and the certificates; multiplied into their pictures. */
  paperLight: ImageBitmap
  /** Icons of the editor on the left monitor. */
  editorIcons: ImageBitmap
  /** Logos on the skill lights. */
  skillLogos: THREE.Texture
  cat: CatFiles
  shelf: ShelfFiles
  doll: THREE.Texture
}

const DIR = '/desk/scene'

export const textureUrl = (name: string, tier: Quality['tier']) => `${DIR}/${name}${tier === 'low' ? '-low' : ''}.webp`

/** Downloads a file; `onData` is called for every piece that arrives, so a slow file can be told from a stuck one. */
async function download(url: string, signal: AbortSignal, onData: () => void): Promise<Blob> {
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`${url}: ${res.status}`)
  if (!res.body) return res.blob()
  const reader = res.body.getReader()
  const parts: Uint8Array<ArrayBuffer>[] = []
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return new Blob(parts)
    parts.push(value)
    onData()
  }
}

async function bitmap(url: string, flip: boolean, signal: AbortSignal, onData: () => void): Promise<ImageBitmap> {
  const file = await download(url, signal, onData)
  // Decoded off the main thread; canvas textures are flipped here because WebGL cannot flip an ImageBitmap.
  return createImageBitmap(file, { imageOrientation: flip ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
}

function texture(img: ImageBitmap, anisotropy: number) {
  const t = new THREE.Texture(img)
  t.flipY = false
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = anisotropy
  t.needsUpdate = true
  return t
}

/** Downloads one of the views outside the window. */
export async function loadView(id: ViewId, tier: Quality['tier'], signal: AbortSignal, onData: () => void = () => {}): Promise<THREE.Texture> {
  return texture(await bitmap(viewTexture(id, tier), true, signal, onData), tier === 'low' ? 2 : 8)
}

/** Downloads the scene in parallel, with the wanted view (the default one when that picture does not load). `onProgress` gets 0..1 by finished files, and is also called while a file comes in. */
export async function loadDeskAssets(tier: Quality['tier'], wanted: ViewId, signal: AbortSignal, onProgress: (p: number) => void): Promise<DeskAssets> {
  let done = 0
  const total = BAKED.length + 13
  const tick = <T,>(p: Promise<T>) =>
    p.then((v) => {
      onProgress(++done / total)
      return v
    })
  const aniso = tier === 'low' ? 2 : 8
  const alive = () => onProgress(done / total)
  // glTF texture coordinates start at the top left, so the baked textures are not flipped.
  const tex = (name: string, flip = false) => tick(bitmap(textureUrl(name, tier), flip, signal, alive)).then((b) => texture(b, aniso))
  const model = (name: string) =>
    tick(
      download(`${DIR}/${name}.glb`, signal, alive)
        .then((b) => b.arrayBuffer())
        .then((buf) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buf, '')),
    )
  const view = async (): Promise<DeskAssets['view']> => {
    try {
      return { id: wanted, map: await loadView(wanted, tier, signal, alive) }
    } catch (e) {
      if (signal.aborted || wanted === DEFAULT_VIEW) throw e
      return { id: DEFAULT_VIEW, map: await loadView(DEFAULT_VIEW, tier, signal, alive) }
    }
  }
  const [desk, books, shelfMap, shelfWall, shown, leaves, paperLight, editorIcons, logos, catMesh, coat, catLight, doll, ...baked] = await Promise.all([
    model('desk'),
    model('shelf'),
    tex('shelf'),
    tick(bitmap(`${DIR}/shelfwall.webp`, true, signal, alive)).then((b) => texture(b, 1)),
    tick(view()),
    tex('leaves', true),
    tick(bitmap(`${DIR}/paper.webp`, false, signal, alive)),
    tick(bitmap(EDITOR_SHEET.src, false, signal, alive)),
    tick(bitmap(SKILL_SHEET.src, false, signal, alive)),
    tick(download(`${DIR}/cat.bin`, signal, alive).then((b) => b.arrayBuffer())),
    tex('cat'),
    tick(bitmap(`${DIR}/catlight.webp`, false, signal, alive)).then((b) => texture(b, 1)),
    tex('doll', true),
    ...BAKED.map((n) => tex(n)),
  ])
  const skillLogos = texture(logos, 4)
  skillLogos.colorSpace = THREE.NoColorSpace // its shader writes display values
  // The cat's shader does its own colour maths.
  coat.colorSpace = catLight.colorSpace = THREE.NoColorSpace
  await MeshoptDecoder.ready
  const parts: DeskAssets['parts'] = new Map()
  for (const { scene } of [desk, books]) {
    scene.updateMatrixWorld(true)
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      let n: THREE.Object3D | null = o
      while (n && !n.name.includes('__')) n = n.parent
      if (!n) return
      const [part, tx] = n.name.split('__')
      parts.set(part, { geometry: o.geometry, texture: tx, matrix: o.matrixWorld.clone() })
    })
  }
  return { parts, baked: Object.fromEntries(BAKED.map((n, i) => [n, baked[i]])) as DeskAssets['baked'], view: shown, leaves, paperLight, editorIcons, skillLogos, cat: { mesh: catMesh, coat, light: catLight }, shelf: { map: shelfMap, wall: shelfWall }, doll }
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`image failed: ${src}`))
    img.src = src
  })
}
