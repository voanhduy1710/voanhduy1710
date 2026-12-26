import * as THREE from 'three'
import { CatMood } from '@/lib/desk/cat'
import { HandModel, HAND_URL } from './hand'
import { readMesh, TONE } from './catFile'
import type { Quality } from '@/lib/desk/quality'
import { META, type V3 } from './meta'

/**
 * The munchkin: one mesh with a painted coat (scripts/desk-scene/cat.py), moved in the vertex shader. The light on it was measured in
 * Blender and is multiplied with the coat here. On top of the skin stand real hairs: thin curved ribbons, sown over the mesh when it
 * loads, so they cost no download.
 */

export type CatFiles = { mesh: ArrayBuffer; coat: THREE.Texture; light: THREE.Texture }

const COMMON = /* glsl */ `
uniform float uBreath, uFurMax, uRange, uLid, uSlide, uTail, uEar, uFlick, uBliss;
uniform vec4 uHand; uniform mat3 uHead; uniform vec3 uHeadMove, uNeck, uEyeC, uLidAxis, uEarBase;
mat3 around(vec3 a, float t) {
  float c = cos(t), s = sin(t), k = 1.0 - c;
  return mat3(k*a.x*a.x+c, k*a.x*a.y+s*a.z, k*a.x*a.z-s*a.y, k*a.x*a.y-s*a.z, k*a.y*a.y+c, k*a.y*a.z+s*a.x, k*a.x*a.z+s*a.y, k*a.y*a.z-s*a.x, k*a.z*a.z+c);
}
/** 0..1: how close the hand is; the fur lies flat under it and is in its shadow. */
float under(vec3 p) { vec3 d = (p - uHand.xyz) * vec3(1.0, 1.15, 1.0); return uHand.w * smoothstep(0.085, 0.022, length(d)); }
// Closed lids lie on the face ('shut' is the way there), open they turn into the head round the eyeball.
void lids(inout vec3 p, inout vec3 n, inout vec3 c, vec3 shut, float lid) {
  if (abs(lid) < 0.4) return;
  // The sleeping cat's lids stay on the face, only their edges draw apart; the file has them half open.
  if (uSlide > 0.0) { p += shut * (1.0 - min(uLid / uSlide, 1.0)); return; }
  float s = sign(lid);
  vec3 e = vec3(uEyeC.x * s, uEyeC.yz);
  mat3 m = around(vec3(uLidAxis.x, uLidAxis.y * s, uLidAxis.z * s), uLid * mix(0.5, -1.36, step(abs(lid), 1.5)));
  float open = smoothstep(0.0, 0.6, uLid);
  p = mix(p + shut, m * (p - e) + e, open);
  n = normalize(mix(n, m * n, open)); c = mix(c, m * c, open);
}
// Everything that moves: ears about their base, breathing in the flanks, the tail from its root, the head about the neck.
void move(inout vec3 p, inout vec3 n, inout vec3 c, float ear, float hw, float tail) {
  if (abs(ear) > 0.01) {
    vec3 b = vec3(uEarBase.x * sign(ear), uEarBase.yz);
    mat3 m = around(normalize(vec3(0.35, 0.2 * sign(ear), -0.9 * sign(ear))), (uEar + uFlick * step(0.0, ear)) * abs(ear));
    p = m * (p - b) + b; n = m * n; c = m * c;
  }
  vec3 body = p;
  float flank = (1.0 - hw) * (1.0 - tail) * smoothstep(0.03, 0.09, p.y);
  body += n * uBreath * flank * 0.0016;
  float sway = tail * tail;
  body.x += sway * uTail * 0.045;
  body.y += sway * (uBliss * 0.045 + abs(uTail) * 0.008);
  p = mix(body, uHead * (p - uNeck) + uNeck + uHeadMove, hw);
  n = normalize(mix(n, uHead * n, hw) + 1e-5);
  c = mix(c, uHead * c, hw);
  c = normalize(c - n * dot(n, c) + 1e-5);
}`

const VERTEX = /* glsl */ `
attribute vec4 aPos, aShut, aNormal, aComb, aWeight; attribute vec2 aUv;
varying vec3 vN, vV; varying vec2 vUv2; varying float vLen, vUnder;
${COMMON}
void main() {
  vec3 p = aPos.xyz * uRange;
  vec3 n = normalize(aNormal.xyz), c = aComb.xyz;
  lids(p, n, c, aShut.xyz * uRange, aPos.w * 4.0);
  move(p, n, c, aNormal.w, aWeight.x, aWeight.y);
  p.y = max(p.y, 0.0002);
  vUnder = under(p);
  vLen = aShut.w; vUv2 = aUv;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vN = normalize(normalMatrix * n); vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`

const LIGHT = /* glsl */ `
vec3 linear(vec3 b) { return mix(b / 12.92, pow((b + 0.055) / 1.055, vec3(2.4)), step(0.04045, b)); }`

const FRAGMENT = /* glsl */ `
uniform sampler2D uCoat, uLight; uniform float uLightMax;
varying vec3 vN, vV; varying vec2 vUv2; varying float vLen, vUnder;
${TONE}${LIGHT}
void main() {
  vec3 base = linear(texture2D(uCoat, vUv2, -0.5).rgb);
  vec3 light = textureLod(uLight, vUv2, 0.0).rgb;
  light *= light * uLightMax * (1.0 - 0.62 * vUnder);
  float rim = 1.0 - clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  // Between the hairs it is a little darker than at their tips.
  vec3 skin = base * light * mix(1.0, mix(0.62, 0.88, smoothstep(0.35, 0.6, base.b)), smoothstep(0.1, 0.45, vLen)) * mix(1.0, 1.25, smoothstep(0.35, 0.6, base.b));
  skin += light * 0.035 * pow(rim, 3.0) * smoothstep(0.02, 0.2, base.g) * (1.0 - smoothstep(0.0, 0.2, vLen));
  gl_FragColor = vec4(film(skin), 1.0);
}`

/** One hair: a ribbon that turns to the camera, standing up from the skin and bending over the way the fur lies. */
const HAIR_VERTEX = /* glsl */ `
attribute vec2 aAt; attribute vec4 iPos, iNormal, iComb, iWeight, iUv;
#ifdef LIDS
attribute vec4 iShut;
#endif
uniform sampler2D uCoat, uLight; uniform float uLightMax, uPixel, uThick, uFew, uLift; uniform vec3 uSun;
varying vec3 vCol; varying float vA;
${COMMON}${LIGHT}
void main() {
  vec3 p = iPos.xyz * uRange, n = normalize(iNormal.xyz), c = iComb.xyz;
  float len = iPos.w * uFurMax, r1 = iUv.z, r2 = iUv.w, t = aAt.y;
#ifdef LIDS
  lids(p, n, c, iShut.xyz * uRange, iShut.w * 4.0);
#endif
  move(p, n, c, iNormal.w, iWeight.x, iWeight.y);
  // No two hairs lie quite the same way.
  vec3 side = cross(n, c);
  c = normalize(c + side * (fract(r1 * 57.31) - 0.5) * mix(0.7, 0.4, iWeight.x));
  float lift = uLift * (0.30 + 1.15 * pow(fract(r2 * 31.7), 1.6));
  float flat_ = under(p);
  lift *= 1.0 - 0.75 * flat_;
  len *= 0.62 + 0.6 * r2 * r2;
  // A few long ones stand out of the coat.
  float wild = step(0.955, fract(r1 * 91.7)) * smoothstep(0.004, 0.006, len);
  len *= 1.0 + 0.6 * wild; lift = mix(lift, uLift * 1.3, wild * (1.0 - flat_));
  vec3 q = p + (n * (lift * t - lift * 0.42 * t * t) + c * (0.45 * t + 0.48 * t * t)) * len;
  vec3 tan = normalize(n * (lift - lift * 0.84 * t) + c * (0.45 + 0.96 * t));
  vec4 mv = modelViewMatrix * vec4(q, 1.0);
  vec3 v = normalize(-mv.xyz), T = normalize(normalMatrix * tan), N = normalize(normalMatrix * n);
  // Never thinner than most of a pixel: what is missing goes into the coverage.
  float px = -mv.z * uPixel, w = uThick * uFew * mix(0.6, 1.0, smoothstep(0.0012, 0.004, len)) * (1.0 - 0.75 * t), wide = max(w, px * 0.62);
  mv.xyz += normalize(cross(T, v)) * aAt.x * wide * 0.5;
  float face = dot(N, normalize(-(modelViewMatrix * vec4(p, 1.0)).xyz));
  vA = clamp(w / wide, 0.0, 1.0) * (1.0 - 0.35 * t);
  vec3 base = linear(textureLod(uCoat, iUv.xy, 1.0).rgb), light = textureLod(uLight, iUv.xy, 0.0).rgb;
  light *= light * uLightMax * (1.0 - 0.62 * flat_);
  float white = smoothstep(0.35, 0.6, base.b);
  // Agouti: a dark hair with a light band, and some that stay dark.
  float tone = r1 < 0.3 ? mix(0.9, 0.55, smoothstep(0.002, 0.005, len)) : 0.8 + mix(0.2, 1.1, smoothstep(0.0015, 0.005, len)) * r1 * smoothstep(0.1, 0.8, t);
  base = mix(base * tone + vec3(0.02, 0.015, 0.009) * step(0.55, r1) * t * smoothstep(0.003, 0.006, len), base * (0.94 + 0.12 * r1), white);
  float s = dot(tan, uSun);
  float gloss = pow(max(0.0, 1.0 - s * s), 12.0);
  // Along the outline the light tips are seen from the side, against the dark: the edge of the coat is darker.
  float velvet = smoothstep(0.004, 0.0015, len);
  float edge = mix(mix(mix(0.48, 0.78, white), 1.0, velvet), 1.0, smoothstep(0.05, 0.65, face));
  // Velvet is as bright as the skin it stands on.
  edge *= mix(1.0, 1.2, velvet * white);
  vCol = (base * light * (mix(mix(mix(0.92, 0.62, smoothstep(0.002, 0.005, len)), 0.97, white), mix(1.22, 1.06, white), t) + 0.35 * gloss * mix(1.0, 0.25, white)) + light * 0.012 * gloss * t) * edge;
  gl_Position = projectionMatrix * mv;
  if (len < 0.0006 || face < -0.45) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`
const HAIR_FRAGMENT = /* glsl */ `
varying vec3 vCol; varying float vA;
${TONE}
void main() { gl_FragColor = vec4(film(vCol), vA); }`

const EYE_VERTEX = /* glsl */ `
varying vec3 vP, vN, vV; void main() { vP = normalize(position); vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`
const EYE_FRAGMENT = /* glsl */ `
uniform vec3 uGaze; uniform float uWide, uGlow; varying vec3 vP, vN, vV;
void main() {
  vec3 g = normalize(uGaze), r = normalize(cross(vec3(0.0, 1.0, 0.0), g)), u = cross(g, r);
  vec3 p = normalize(vP);
  float x = dot(p, r), y = dot(p, u), d = length(vec2(x, y));
  float a = atan(y, x), w = fwidth(d) * 1.2;
  float ray = 0.86 + 0.14 * sin(a * 41.0 + 3.0 * sin(a * 7.0)) * sin(a * 17.0 + 1.0);
  // Straw round the pupil, grey-green outside it, a wide dark rim.
  vec3 iris = mix(vec3(0.37, 0.305, 0.145), vec3(0.16, 0.142, 0.074), smoothstep(0.36, 0.74, d)) * ray;
  iris *= 0.62 + 0.62 * smoothstep(0.55, -0.6, y);
  iris = mix(iris, vec3(0.028, 0.021, 0.015), smoothstep(0.60 - w, 0.80 + w, d));
  float slit = length(vec2(x / mix(0.28, 0.45, uWide), y / 0.66));
  vec3 c = mix(vec3(0.006), iris, smoothstep(1.0 - w * 3.0, 1.0 + w * 3.0, slit));
  // The upper lid throws its shadow on the ball.
  c *= mix(1.0, 0.16, smoothstep(0.02, 0.5, vP.y));
  if (dot(p, g) < 0.0) c = vec3(0.03, 0.02, 0.014);
  c *= uGlow;
  // The window on the wet surface: soft, on the upper edge of the pupil.
  vec2 k = abs(vec2(x + 0.07, y - 0.27)) / vec2(0.115, 0.15);
  c += vec3(0.80, 0.86, 0.92) * smoothstep(1.35, 0.1, length(k)) * 0.75 * uGlow;
  c += vec3(0.3, 0.33, 0.4) * 0.012 * pow(1.0 - clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0), 3.0);
  gl_FragColor = vec4(mix(1.055 * pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.4)) - 0.055, c * 12.92, step(c, vec3(0.0031308))), 1.0);
}`

/** Whiskers: seen against the white muzzle they all but vanish. */
const WHISKER_VERTEX = /* glsl */ `
varying float vA; void main() {
  vec3 eye = normalize((inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz);
  vA = mix(0.42, 0.2, smoothstep(0.1, 0.45, eye.x * sign(position.x)));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`
const WHISKER_FRAGMENT = /* glsl */ `varying float vA; void main() { gl_FragColor = vec4(0.80, 0.76, 0.70, vA); }`

/** Sows hairs over the skin, or over the lids: evenly by area, on every place with fur. The same cat every time. */
function sow(count: number, onLids: boolean, index: Uint16Array, pos: Int16Array, shut: Int16Array, normal: Int8Array, comb: Int8Array, weight: Uint8Array, uv: Uint16Array) {
  let s = 1234567
  const rnd = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
  const tris = index.length / 3
  const sum = new Float32Array(tris)
  let total = 0
  for (let t = 0; t < tris; t++) {
    const [a, b, c] = [index[t * 3] * 4, index[t * 3 + 1] * 4, index[t * 3 + 2] * 4]
    if ((pos[a + 3] !== 0) === onLids && shut[a + 3] + shut[b + 3] + shut[c + 3] > 0) {
      const [ux, uy, uz, vx, vy, vz] = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2], pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]]
      // Denser on the head, where one looks.
      total += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * (1 + weight[a] / 255)
    }
    sum[t] = total
  }
  const out = { iPos: new Int16Array(count * 4), iNormal: new Int8Array(count * 4), iComb: new Int8Array(count * 4), iWeight: new Uint8Array(count * 4), iUv: new Uint16Array(count * 4), iShut: new Int16Array(onLids ? count * 4 : 0) }
  for (let i = 0; i < count; i++) {
    const want = rnd() * total
    let lo = 0
    let hi = tris - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (sum[mid] < want) lo = mid + 1
      else hi = mid
    }
    let [u, v] = [rnd(), rnd()]
    if (u + v > 1) [u, v] = [1 - u, 1 - v]
    const w = 1 - u - v
    const [a, b, c] = [index[lo * 3], index[lo * 3 + 1], index[lo * 3 + 2]]
    const mix = (from: ArrayLike<number>, n: number, k: number) => from[a * n + k] * w + from[b * n + k] * u + from[c * n + k] * v
    for (let k = 0; k < 3; k++) out.iPos[i * 4 + k] = mix(pos, 4, k)
    out.iPos[i * 4 + 3] = mix(shut, 4, 3)
    if (onLids) {
      for (let k = 0; k < 3; k++) out.iShut[i * 4 + k] = mix(shut, 4, k)
      out.iShut[i * 4 + 3] = pos[a * 4 + 3]
    }
    for (let k = 0; k < 4; k++) {
      out.iNormal[i * 4 + k] = mix(normal, 4, k)
      out.iComb[i * 4 + k] = mix(comb, 4, k)
      out.iWeight[i * 4 + k] = mix(weight, 4, k)
    }
    out.iUv[i * 4] = mix(uv, 2, 0)
    out.iUv[i * 4 + 1] = mix(uv, 2, 1)
    out.iUv[i * 4 + 2] = rnd() * 65535
    out.iUv[i * 4 + 3] = rnd() * 65535
  }
  return out
}

/** How many hairs: phones and slow computers, others. */
const HAIRS = [28000, 110000]
const LID_HAIRS = [900, 2600]
/** All of them are drawn while a pixel covers less than this on the cat (metres); from further away fewer, at least this part. */
const HAIR_PX = 0.00065
const LEAST = 0.16

const AHEAD = new THREE.Vector3(0, 0, 1)
const quat = (r: V3[]) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().set(...r[0], 0, ...r[1], 0, ...r[2], 0, 0, 0, 0, 1))

export class CatModel {
  readonly root = new THREE.Group()
  readonly mood = new CatMood()
  private readonly mat: THREE.ShaderMaterial
  private readonly hairMat: THREE.ShaderMaterial
  private readonly shared: Record<string, THREE.IUniform>
  /** One per eye: they look a little outwards at rest. */
  private readonly eyes: THREE.ShaderMaterial[]
  private readonly headGroup = new THREE.Group()
  private readonly far = new THREE.Vector3()
  private readonly trash: { dispose(): void }[] = []
  private readonly rest = quat(META.cat.pose.rotation)
  private readonly restMove = new THREE.Vector3(...META.cat.pose.move)
  private readonly turn = new THREE.Quaternion()
  private readonly extra = new THREE.Quaternion()
  private readonly angles = new THREE.Euler()
  private readonly balls: THREE.Mesh[] = []
  private readonly restInverse: THREE.Matrix4
  private hand: HandModel | null = null
  private fetching = false
  /** Set by the scene: gets the hand's shader ready before it is seen, so that its first move does not stutter. */
  prepare: (o: THREE.Object3D) => Promise<unknown> = () => Promise.resolve()
  private gone = false
  private readonly mat4 = new THREE.Matrix4()
  private readonly neck = new THREE.Vector3(...META.cat.neck)

  constructor(files: CatFiles, tier: Quality['tier']) {
    const { head, streams } = readMesh<{ range: number; furMax: number; lightMax: number }>(files.mesh)
    const get = (n: string) => {
      const s = streams.get(n)
      if (!s) throw new Error(`cat.bin has no ${n}`)
      return s.bytes.buffer
    }
    const index = new Uint16Array(get('index'))
    const raw = { pos: new Int16Array(get('aPos')), shut: new Int16Array(get('aShut')), normal: new Int8Array(get('aNormal')), comb: new Int8Array(get('aComb')), weight: new Uint8Array(get('aWeight')), uv: new Uint16Array(get('aUv')) }
    const g = this.keep(new THREE.BufferGeometry())
    g.setIndex(new THREE.BufferAttribute(index, 1))
    g.setAttribute('aPos', new THREE.BufferAttribute(raw.pos, 4, true))
    g.setAttribute('position', g.getAttribute('aPos'))
    g.setAttribute('aShut', new THREE.BufferAttribute(raw.shut, 4, true))
    g.setAttribute('aNormal', new THREE.BufferAttribute(raw.normal, 4, true))
    g.setAttribute('aComb', new THREE.BufferAttribute(raw.comb, 4, true))
    g.setAttribute('aWeight', new THREE.BufferAttribute(raw.weight, 4, true))
    g.setAttribute('aUv', new THREE.BufferAttribute(raw.uv, 2, true))
    const v = (a: readonly number[]) => new THREE.Vector3(a[0], a[1], a[2])
    const c = META.cat
    // Shared by the skin and the hairs.
    this.shared = {
      uCoat: { value: files.coat }, uLight: { value: files.light }, uLightMax: { value: head.lightMax }, uRange: { value: head.range }, uFurMax: { value: head.furMax },
      uBreath: { value: 0 }, uLid: { value: 1 }, uSlide: { value: c.lidSlide }, uTail: { value: 0 }, uEar: { value: 0 }, uFlick: { value: 0 }, uBliss: { value: 0 }, uHand: { value: new THREE.Vector4() },
      uHead: { value: new THREE.Matrix3() }, uHeadMove: { value: new THREE.Vector3() }, uNeck: { value: this.neck }, uEyeC: { value: v(c.eyes[0]) }, uLidAxis: { value: v(c.lidAxis) }, uEarBase: { value: v(c.earBase) },
    }
    this.mat = this.keep(new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: this.shared }))
    // Hairs
    const count = HAIRS[tier === 'low' ? 0 : 1]
    const hg = this.keep(new THREE.InstancedBufferGeometry())
    const steps = tier === 'low' ? 2 : 3
    const at: number[] = []
    const hi: number[] = []
    for (let i = 0; i < steps; i++) {
      at.push(-1, i / steps, 1, i / steps)
      if (i) hi.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2)
    }
    at.push(0, 1)
    hi.push(steps * 2 - 2, steps * 2 - 1, steps * 2)
    hg.setAttribute('aAt', new THREE.Float32BufferAttribute(at, 2))
    hg.setIndex(hi)
    const lg = this.keep(new THREE.InstancedBufferGeometry())
    lg.setAttribute('aAt', hg.getAttribute('aAt'))
    lg.setIndex(hi)
    const lidCount = LID_HAIRS[tier === 'low' ? 0 : 1]
    for (const [geo, n, onLids] of [[hg, count, false], [lg, lidCount, true]] as const) {
      const sown = sow(n, onLids, index, raw.pos, raw.shut, raw.normal, raw.comb, raw.weight, raw.uv)
      for (const [name, data] of Object.entries(sown)) if (data.length) geo.setAttribute(name, new THREE.InstancedBufferAttribute(data, 4, true))
      geo.instanceCount = n
    }
    this.hairMat = this.keep(
      new THREE.ShaderMaterial({
        vertexShader: HAIR_VERTEX,
        fragmentShader: HAIR_FRAGMENT,
        side: THREE.DoubleSide,
        alphaToCoverage: true,
        // The coverage must not end up in the canvas' own alpha: the page would shine through.
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.ZeroFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
        uniforms: { ...this.shared, uPixel: { value: 0.001 }, uThick: { value: 0.00042 * c.scale }, uFew: { value: 1 }, uLift: { value: 0.66 }, uSun: { value: new THREE.Vector3(-0.3, 0.8, 0.5).normalize() } },
      }),
    )
    const hairs = new THREE.Mesh(hg, this.hairMat)
    hairs.frustumCulled = false
    hairs.renderOrder = 1
    const size = new THREE.Vector2()
    hairs.onBeforeRender = (r, _s, cam) => {
      // How wide a pixel is, one metre from the camera.
      const px = 2 / (cam.projectionMatrix.elements[5] * r.getDrawingBufferSize(size).y)
      this.hairMat.uniforms.uPixel.value = px
      // From further away single hairs are finer than a pixel: fewer do, each as wide as those it stands for.
      const share = Math.min(1, Math.max(LEAST, (HAIR_PX / (px * this.far.setFromMatrixPosition(cam.matrixWorld).distanceTo(this.root.position))) ** 1.4))
      hg.instanceCount = Math.round(count * share)
      lg.instanceCount = Math.round(lidCount * share)
      this.hairMat.uniforms.uFew.value = 1 / share
    }
    const lidMat = this.keep(this.hairMat.clone())
    lidMat.uniforms = this.hairMat.uniforms
    lidMat.defines = { LIDS: 1 }
    const lidHairs = new THREE.Mesh(lg, lidMat)
    lidHairs.frustumCulled = false
    lidHairs.renderOrder = 1
    const fur = new THREE.Mesh(g, this.mat)
    fur.frustumCulled = false
    this.eyes = c.eyes.map(() => this.keep(new THREE.ShaderMaterial({ vertexShader: EYE_VERTEX, fragmentShader: EYE_FRAGMENT, uniforms: { uGaze: { value: new THREE.Vector3(0, 0, 1) }, uWide: { value: this.shared.uSlide.value ? 0.4 : 1 }, uGlow: { value: 1 } } })))
    const ball = this.keep(new THREE.SphereGeometry(c.eyeR, 40, 28))
    const inner = new THREE.Group()
    inner.position.copy(this.neck).negate()
    c.eyes.forEach((at, i) => {
      const e = new THREE.Mesh(ball, this.eyes[i])
      this.balls.push(e)
      e.position.set(...at)
      inner.add(e)
    })
    inner.add(this.whiskers())
    this.headGroup.add(inner)
    this.root.add(fur, hairs, lidHairs, this.headGroup)
    this.root.position.set(...c.at)
    this.root.rotation.y = c.turn
    this.root.scale.setScalar(c.scale)
    this.restInverse = new THREE.Matrix4().compose(this.neck.clone().add(this.restMove), this.rest, new THREE.Vector3(1, 1, 1)).invert()
    this.step(0, null, true)
  }

  private keep<T extends { dispose(): void }>(d: T): T {
    this.trash.push(d)
    return d
  }

  private whiskers() {
    const pos: number[] = []
    const index: number[] = []
    for (const w of META.cat.whiskers) {
      const pts = new THREE.CatmullRomCurve3(w.map((p) => new THREE.Vector3(...p))).getPoints(8)
      const base = pos.length / 3
      pts.forEach((p, i) => {
        const r = 0.0002 * Math.min(1.05 - i / 8, 0.35 + i * 0.4)
        for (let k = 0; k < 3; k++) pos.push(p.x + Math.cos((k * Math.PI * 2) / 3) * r * 0.4, p.y + Math.sin((k * Math.PI * 2) / 3) * r, p.z + Math.cos((k * Math.PI * 2) / 3) * r)
      })
      for (let i = 0; i < 8; i++) for (let k = 0; k < 3; k++) {
        const [a, b] = [base + i * 3 + k, base + i * 3 + ((k + 1) % 3)]
        index.push(a, b, b + 3, a, b + 3, a + 3)
      }
    }
    const g = this.keep(new THREE.BufferGeometry())
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setIndex(index)
    return new THREE.Mesh(g, this.keep(new THREE.ShaderMaterial({ vertexShader: WHISKER_VERTEX, fragmentShader: WHISKER_FRAGMENT, side: THREE.DoubleSide, transparent: true, depthWrite: false })))
  }

  /** One frame. Returns whether it is still moving on its own. */
  step(dt: number, _camera: THREE.Camera | null, still: boolean): boolean {
    const m = this.mood
    if (m.petting) this.fetchHand()
    const moving = m.step(dt, still)
    const u = this.shared
    const t = still ? 0 : m.time
    // Asleep: a slow deep breath every four seconds, which lifts the flank and, a little, the head.
    const breath = still ? 0 : Math.sin(t * 1.5) + 0.18 * Math.sin(t * 3 - 0.6)
    u.uBreath.value = breath * 1.6
    u.uLid.value = m.eyes
    u.uTail.value = m.tail * 0.35
    u.uFlick.value = m.flick * 0.17
    u.uEar.value = m.bliss * 0.3 + m.push * 0.25
    // It pushes the crown up into the hand and lets it sink again.
    const purr = m.bliss * Math.sin(t * 47) * 0.0009
    this.angles.set(-0.055 * m.push + breath * 0.006 + purr, 0.05 * m.push, 0.05 * m.push * Math.sin(m.hand.along * 3))
    this.turn.copy(this.rest).multiply(this.extra.setFromEuler(this.angles))
    const move = u.uHeadMove.value as THREE.Vector3
    move.copy(this.restMove)
    move.y += 0.0022 * m.push + breath * 0.0006
    this.headGroup.quaternion.copy(this.turn)
    this.headGroup.position.copy(this.neck).add(move)
    ;(u.uHead.value as THREE.Matrix3).setFromMatrix4(this.mat4.makeRotationFromQuaternion(this.turn))
    this.eyes.forEach((eye, i) => {
      // Set wide in the head, two eyes straight ahead would squint: each keeps a part of its own direction.
      const [x, y, z] = META.cat.eyeAxis
      ;(eye.uniforms.uGaze.value as THREE.Vector3).set(i === 0 ? x : -x, y, z).lerp(AHEAD, 0.35).normalize()
      this.balls[i].visible = m.eyes > 0.02
    })
    if (this.hand) {
      const near = this.hand.place(m.hand, this.headGroup, this.restInverse)
      ;(u.uHand.value as THREE.Vector4).set(near.x, near.y, near.z, near.w)
    }
    return moving || m.petting
  }

  /** Fetches the hand, once: when the visitor comes to the cat, so that it is there when they pet it. */
  fetchHand() {
    if (this.fetching) return
    this.fetching = true
    fetch(HAND_URL)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then(async (b) => {
        if (this.gone) return
        const hand = new HandModel(b)
        await this.prepare(hand.root).catch(() => {})
        // Not released before that has ended: it keeps asking for the state of its program.
        if (this.gone) return hand.dispose()
        this.hand = this.keep(hand)
        this.root.add(hand.root)
        this.mood.handReady = true
      })
      .catch(() => {
        this.fetching = false // tried again when it is petted
        this.mood.cancel()
      })
  }

  /** The top of its head in the room, where the hearts start. */
  crown(out: THREE.Vector3) {
    this.headGroup.updateWorldMatrix(true, false)
    return this.headGroup.localToWorld(out.set(0, 0.1, 0.03))
  }

  dispose() {
    this.gone = true
    for (const d of this.trash) d.dispose()
    this.mat.uniforms.uCoat.value.dispose()
    this.mat.uniforms.uLight.value.dispose()
  }
}
