import * as THREE from 'three'
import { readMesh, TONE } from './catFile'

/**
 * The hand that strokes the cat: our own model (scripts/desk-scene/hand.py), fetched when the visitor comes to the cat. Its way over
 * the head was worked out on the cat's shape, so that it lies in the fur and never goes through. The room's lamps are in the file.
 */
export const HAND_URL = '/desk/scene/hand.bin'

type Head = { range: number; scale: number; bendZ: number; arm: [number, number, number]; ambient: number[]; gain: number; lamps: number[][]; steps: number[][] }

const VERTEX = /* glsl */ `
attribute vec4 aPos, aNormal, aColor;
uniform float uRange, uScale, uBend, uBendZ;
varying vec3 vN, vV, vC; varying float vWool, vShade;
void main() {
  vec3 p = aPos.xyz * uRange * 1000.0, n = aNormal.xyz;
  // The fingers lie round what they touch.
  float a = uBend * max(aPos.w, 0.0), c = cos(a), s = sin(a), z = p.z - uBendZ;
  p = vec3(p.x, p.y * c - z * s, p.y * s + z * c + uBendZ);
  n = vec3(n.x, n.y * c - n.z * s, n.y * s + n.z * c);
  vec4 mv = modelViewMatrix * vec4(p * uScale, 1.0);
  vN = normalize(mat3(modelMatrix) * n); vV = normalize(cameraPosition - (modelMatrix * vec4(p * uScale, 1.0)).xyz);
  vC = aColor.rgb * aColor.rgb; vShade = aColor.a; vWool = max(aNormal.w, 0.0);
  gl_Position = projectionMatrix * mv;
}`
const FRAGMENT = /* glsl */ `
uniform vec3 uAmbient, uDir[LAMPS], uCol[LAMPS]; uniform float uGain;
varying vec3 vN, vV, vC; varying float vWool, vShade;
${TONE}
void main() {
  vec3 n = normalize(vN), v = normalize(vV), sum = uAmbient, shine = vec3(0.0);
  float skin = 1.0 - vWool;
  for (int i = 0; i < LAMPS; i++) {
    float d = dot(n, uDir[i]);
    // Light goes a little way through skin: the edge of the shadow is soft and red.
    vec3 wrap = mix(vec3(0.1), vec3(0.26, 0.17, 0.14), skin);
    sum += uCol[i] * clamp((vec3(d) + wrap) / (1.0 + wrap), 0.0, 1.0);
    float h = max(dot(n, normalize(uDir[i] + v)), 0.0);
    shine += uCol[i] * (pow(h, 22.0) * 0.05 + pow(h, 70.0) * 0.04) * skin;
  }
  float rim = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
  vec3 c = vC * sum * vShade + shine * vShade + sum * rim * mix(0.02, 0.05, vWool);
  gl_FragColor = vec4(film(c * uGain), 1.0);
}`

const UP = new THREE.Vector3(0, 1, 0)

export class HandModel {
  readonly root = new THREE.Group()
  private readonly geo = new THREE.BufferGeometry()
  private readonly mat: THREE.ShaderMaterial
  private readonly steps: { p: THREE.Vector3; q: THREE.Quaternion; bend: number }[]
  private readonly arm: THREE.Vector3
  private readonly p = new THREE.Vector3()
  private readonly q = new THREE.Quaternion()
  private readonly local = new THREE.Matrix4()
  private readonly one = new THREE.Vector3(1, 1, 1)
  private readonly near = new THREE.Vector4()

  constructor(file: ArrayBuffer) {
    const { head, streams } = readMesh<Head>(file)
    const get = (n: string) => {
      const s = streams.get(n)
      if (!s) throw new Error(`hand.bin has no ${n}`)
      return s.bytes.buffer
    }
    this.geo.setIndex(new THREE.BufferAttribute(new Uint16Array(get('index')), 1))
    this.geo.setAttribute('aPos', new THREE.BufferAttribute(new Int16Array(get('aPos')), 4, true))
    this.geo.setAttribute('position', this.geo.getAttribute('aPos'))
    this.geo.setAttribute('aNormal', new THREE.BufferAttribute(new Int8Array(get('aNormal')), 4, true))
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(new Uint8Array(get('aColor')), 4, true))
    this.steps = head.steps.map((s) => ({ p: new THREE.Vector3(s[0], s[1], s[2]), q: new THREE.Quaternion(s[3], s[4], s[5], s[6]), bend: s[7] }))
    this.arm = new THREE.Vector3(...head.arm)
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      defines: { LAMPS: head.lamps.length },
      uniforms: {
        uRange: { value: head.range }, uScale: { value: head.scale }, uBend: { value: 0 }, uBendZ: { value: head.bendZ }, uGain: { value: head.gain },
        uAmbient: { value: new THREE.Vector3(...(head.ambient as [number, number, number])) },
        uDir: { value: head.lamps.map((l) => new THREE.Vector3(l[0], l[1], l[2])) },
        uCol: { value: head.lamps.map((l) => new THREE.Vector3(l[3], l[4], l[5])) },
      },
    })
    const mesh = new THREE.Mesh(this.geo, this.mat)
    mesh.frustumCulled = false
    this.root.add(mesh)
    this.root.matrixAutoUpdate = false
    this.root.visible = false
  }

  /** Puts the hand where the mood wants it. The head carries it along. Returns the middle of the palm and how much it touches (w). */
  place(at: { come: number; along: number; lift: number }, head: THREE.Object3D, restInverse: THREE.Matrix4) {
    this.root.visible = at.come > 0.001
    if (!this.root.visible) return this.near.set(0, 0, 0, 0)
    const x = Math.min(0.9999, Math.max(0, at.along)) * (this.steps.length - 1)
    const [a, b] = [this.steps[Math.floor(x)], this.steps[Math.floor(x) + 1]]
    const k = x - Math.floor(x)
    this.p.lerpVectors(a.p, b.p, k)
    this.q.slerpQuaternions(a.q, b.q, k)
    const far = 1 - at.come
    this.mat.uniforms.uBend.value = (a.bend + (b.bend - a.bend) * k) * (1 - 0.45 * at.lift) * (1 - 0.6 * Math.min(1, far * 4))
    this.p.addScaledVector(UP, 0.03 * at.lift + 0.09 * Math.sin(Math.min(1, far * 1.6) * Math.PI * 0.5)).addScaledVector(this.arm, 0.62 * far)
    head.updateMatrix()
    this.root.matrix.copy(head.matrix).multiply(restInverse).multiply(this.local.compose(this.p, this.q, this.one))
    this.root.matrixWorldNeedsUpdate = true
    // The palm, in the cat's own space.
    this.p.set(0, -12, 75).multiplyScalar(this.mat.uniforms.uScale.value).applyMatrix4(this.root.matrix)
    return this.near.set(this.p.x, this.p.y, this.p.z, Math.max(0, 1 - far * 6) * (1 - 0.7 * at.lift))
  }

  dispose() {
    this.geo.dispose()
    this.mat.dispose()
  }
}
