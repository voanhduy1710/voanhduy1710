/**
 * Compresses the cat's mesh: node pack-cat.mjs <workDir> <out.bin>   (called by pack.py; needs `npm i meshoptimizer` in or above workDir)
 *
 * Reads cat-streams.json + cat-streams.bin (written by pack.py) and writes one file: a 4-byte length, a JSON header with one entry per
 * stream, then the meshopt-coded streams. src/components/desk/scene/cat.ts reads it.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const [work, out] = process.argv.slice(2).map((p) => resolve(p))
const { MeshoptEncoder } = await import(pathToFileURL(createRequire(`${work}/x.js`).resolve('meshoptimizer')).href)
await MeshoptEncoder.ready

const head = JSON.parse(readFileSync(`${work}/cat-streams.json`, 'utf8'))
const raw = readFileSync(`${work}/cat-streams.bin`)
const streams = head.streams.map((s) => ({ ...s, data: new Uint8Array(raw.buffer, raw.byteOffset + s.offset, s.count * s.stride).slice() }))
const index = streams.find((s) => s.name === 'index')
const [remap, unique] = MeshoptEncoder.reorderMesh(new Uint32Array(index.data.buffer), true, true)
const order = new Uint32Array(index.data.buffer) // reorderMesh works in place
const parts = []
const meta = []
let at = 0
const put = (name, data, count, stride, mode) => {
  const code = MeshoptEncoder.encodeGltfBuffer(data, count, stride, mode)
  const pad = (4 - (code.length % 4)) % 4
  parts.push(code, new Uint8Array(pad))
  meta.push({ name, count, stride, mode, offset: at, length: code.length })
  at += code.length + pad
}
put('index', new Uint8Array(new Uint16Array(order).buffer), order.length, 2, 'TRIANGLES')
for (const s of streams) {
  if (s === index) continue
  const moved = new Uint8Array(unique * s.stride)
  for (let i = 0; i < s.count; i++) if (remap[i] !== 0xffffffff) moved.set(s.data.subarray(i * s.stride, (i + 1) * s.stride), remap[i] * s.stride)
  put(s.name, moved, unique, s.stride, 'ATTRIBUTES')
}
let json = JSON.stringify({ ...head, streams: meta })
json += ' '.repeat((4 - (json.length % 4)) % 4)
const len = new Uint8Array(new Uint32Array([json.length]).buffer)
writeFileSync(out, Buffer.concat([len, Buffer.from(json), ...parts]))
console.log(`${out.split(/[\\/]/).pop()} ${Math.round((4 + json.length + at) / 1024)} KB, ${unique} vertices, ${order.length / 3} triangles`)
