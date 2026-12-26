import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

/** The same film curve as the baked room (tone() in scripts/desk-scene/lib.py). */
export const TONE = /* glsl */ `
vec3 film(vec3 x) {
  x = max(x, 0.0) * 1.16;
  float peak = max(x.r, max(x.g, x.b));
  float k = pow(clamp((peak - 0.8) / 6.0, 0.0, 1.0), 0.8) * 0.55;
  x = mix(x, vec3(peak), k) * 0.62;
  vec3 y = clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  return mix(1.055 * pow(y, vec3(1.0 / 2.4)) - 0.055, y * 12.92, step(y, vec3(0.0031308)));
}`

/** Reads a file written by scripts/desk-scene/pack-cat.mjs: a header and meshopt-coded streams. `MeshoptDecoder.ready` must have passed. */
export function readMesh<T>(buf: ArrayBuffer) {
  const n = new DataView(buf).getUint32(0, true)
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as T & { streams: { name: string; count: number; stride: number; mode: string; offset: number; length: number }[] }
  const out = new Map<string, { bytes: Uint8Array<ArrayBuffer>; count: number }>()
  for (const s of head.streams) {
    const bytes = new Uint8Array(s.count * s.stride)
    MeshoptDecoder.decodeGltfBuffer(bytes, s.count, s.stride, new Uint8Array(buf, 4 + n + s.offset, s.length), s.mode)
    out.set(s.name, { bytes, count: s.count })
  }
  return { head, streams: out }
}
