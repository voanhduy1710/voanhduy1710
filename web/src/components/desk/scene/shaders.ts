import * as THREE from 'three'

/** Small unlit shaders for the parts of the desk that move: skill lights, steam and soft glows. Colours are display values. */

const VIEW_NORMAL = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
varying vec2 vUv;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  vUv = uv;
  gl_Position = projectionMatrix * mv;
}`

/**
 * Glass balls lit from inside, each with a logo on its milky core (one instanced mesh). Per ball: `aCell` is the logo's
 * cell in the sheet (x, y; x < 0: none), `aTint` the colour of the glass.
 */
export function skillMaterial(sheet: THREE.Texture, cols: number, rows: number) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: { uSheet: { value: sheet }, uGrid: { value: new THREE.Vector2(cols, rows) }, uTime: { value: 0 }, uPlace: { value: -1 } },
    vertexShader: /* glsl */ `
attribute vec2 aCell; attribute vec3 aTint; attribute float aPlace;
uniform float uPlace; varying float vLit;
varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec2 vCell; varying vec3 vTint; varying float vK;
void main() {
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  vP = position;
  vCell = aCell; vTint = aTint; vK = float(gl_InstanceID);
  vLit = max(1.0 - step(0.5, abs(aPlace - uPlace)), step(uPlace, -1.5));
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: /* glsl */ `
uniform sampler2D uSheet; uniform vec2 uGrid; uniform float uTime; varying float vLit;
varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec2 vCell; varying vec3 vTint; varying float vK;
void main() {
  vec3 n = normalize(vN);
  float f = clamp(dot(n, normalize(vV)), 0.0, 1.0);
  float r = sqrt(1.0 - f * f);
  float pulse = 0.97 + 0.03 * sin(uTime * 1.3 + vK * 1.7);
  // Milky core, warm white, taking the colour of the glass towards the edge.
  vec3 milk = mix(vec3(1.0, 0.965, 0.89), mix(vTint, vec3(1.0, 0.95, 0.86), 0.45), smoothstep(0.35, 0.86, r)) * pulse;
  vec3 c = milk * (0.86 + 0.14 * f);
  // The logo, printed on the front of the core.
  vec2 q = vP.xy / 0.6 * 0.5 + 0.5;
  vec2 inside = step(vec2(0.0), q) * step(q, vec2(1.0));
  vec2 uv = (vCell + vec2(clamp(q.x, 0.02, 0.98), 1.0 - clamp(q.y, 0.02, 0.98))) / uGrid;
  vec4 logo = texture2D(uSheet, uv, -0.7);
  c = mix(c, logo.rgb, logo.a * inside.x * inside.y * step(0.0, vCell.x) * step(0.0, vP.z));
  // Clear glass around it: a darker line, then a bright coloured rim.
  c = mix(c, vTint * 0.42, smoothstep(0.8, 0.88, r));
  c += vTint * (smoothstep(0.86, 0.97, r) * 1.05);
  float low = smoothstep(0.55, 1.0, dot(n, normalize(vec3(0.3, -0.82, 0.42))));
  c += vTint * low * 0.22;
  float hi = smoothstep(0.9, 0.97, dot(n, normalize(vec3(-0.46, 0.68, 0.55))));
  c += vec3(1.0, 0.98, 0.92) * hi * 0.34;
  c += vTint * (0.1 + 0.55 * smoothstep(0.6, 1.0, r)) * vLit;
  gl_FragColor = vec4(c, 0.98);
}`,
  })
}

/** Glass tube with light beads running through it (no per-bead objects; the beads are drawn in the shader). */
export function tubeMaterial(opts: { from: THREE.ColorRepresentation; to: THREE.ColorRepresentation; length: number; radius: number; spacing: number; speed: number; phase: number }) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uFrom: { value: disp(opts.from) },
      uTo: { value: disp(opts.to) },
      uLen: { value: opts.length },
      uR: { value: opts.radius },
      uGap: { value: opts.spacing },
      uSpeed: { value: opts.speed },
      uPhase: { value: opts.phase },
      uTime: { value: 0 },
    },
    vertexShader: VIEW_NORMAL,
    fragmentShader: /* glsl */ `
uniform vec3 uFrom; uniform vec3 uTo; uniform float uLen; uniform float uR; uniform float uGap; uniform float uSpeed; uniform float uPhase; uniform float uTime;
varying vec3 vN; varying vec3 vV; varying vec2 vUv;
void main() {
  vec3 n = normalize(vN);
  float f = clamp(dot(n, normalize(vV)), 0.0, 1.0);
  float across = 1.0 - f * f;
  vec3 col = mix(uFrom, uTo, smoothstep(0.45, 1.0, vUv.x));
  float rim = smoothstep(0.35, 1.0, across);
  float shine = smoothstep(0.9, 0.98, dot(n, normalize(vec3(-0.25, 0.75, 0.6))));
  float s = vUv.x * uLen;
  float k = mod(s - uTime * uSpeed + uPhase, uGap) - uGap * 0.5;
  float d = (k * k) / (uR * uR) + across;
  float bead = smoothstep(0.42, 0.12, d);
  float halo = exp(-d * 1.1);
  vec3 c = col * (0.42 + rim * 0.75 + halo * 0.7) + vec3(shine * 0.35) + mix(col, vec3(1.0, 0.97, 0.88), 0.75) * bead;
  float a = 0.24 + rim * 0.62 + shine * 0.4 + halo * 0.4 + bead;
  gl_FragColor = vec4(c, min(a, 1.0));
}`,
  })
}

/** A thin sheet of glass with round corners: nearly clear, a sheen from the top left, a bright edge (`uLit` 0..1: brighter). */
export function glassMaterial(w: number, h: number, corner: number) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uHalf: { value: new THREE.Vector2(w / 2, h / 2) }, uCorner: { value: corner }, uLit: { value: 0 } },
    vertexShader: /* glsl */ `
varying vec2 vP;
void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
uniform vec2 uHalf; uniform float uCorner; uniform float uLit;
varying vec2 vP;
void main() {
  vec2 q = abs(vP) - uHalf + uCorner;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uCorner;
  float px = fwidth(d);
  float inside = smoothstep(px, -px, d + 0.002);
  float edge = smoothstep(0.0035 + px, 0.001, abs(d + 0.004));
  float soft = exp(min(d, 0.0) / 0.016);
  float s = (vP.x + vP.y * 1.6) / uHalf.x;
  float sheen = smoothstep(-1.15, -0.55, s) * smoothstep(-0.1, -0.5, s);
  float up = 0.5 + 0.5 * vP.y / uHalf.y;
  vec3 c = mix(vec3(0.62, 0.74, 0.92), vec3(1.0, 0.8, 0.5), uLit * 0.8);
  float a = 0.055 + 0.05 * sheen + 0.05 * up * up + soft * (0.1 + 0.16 * uLit) + edge * (0.34 + 0.2 * up + 0.4 * uLit);
  gl_FragColor = vec4(c, a * inside);
}`,
  })
}

/** Additive radial glow on a camera-facing square (stands in for a bloom pass, at almost no cost). */
export function glowMaterial(color: THREE.ColorRepresentation, strength: number, falloff = 2.2) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: disp(color) }, uPower: { value: strength }, uFall: { value: falloff } },
    vertexShader: /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
uniform vec3 uColor; uniform float uPower; uniform float uFall;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  float d = clamp(1.0 - length(vUv), 0.0, 1.0);
  float g = pow(d, uFall) * uPower;
  gl_FragColor = vec4(uColor * g + (hash(gl_FragCoord.xy) - 0.5) / 255.0 * step(0.001, g), 1.0);
}`,
  })
}

/** Two curling ribbons of steam. */
export function steamMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
uniform float uTime;
varying vec2 vUv;
float ribbon(float x, float y, float seed) {
  float t = uTime * 0.55;
  float sway = sin(y * 5.5 - t * 2.0 + seed) * 0.13 + sin(y * 11.0 - t * 2.9 + seed * 2.3) * 0.055;
  sway *= smoothstep(0.0, 0.35, y);
  float w = mix(0.035, 0.16, y);
  float d = (x - sway) / w;
  float edge = exp(-d * d * 1.6);
  float thread = 0.55 + 0.45 * sin(d * 3.0 + y * 9.0 - t * 3.0 + seed);
  return edge * thread;
}
void main() {
  float x = vUv.x * 2.0 - 1.0;
  float y = vUv.y;
  float a = ribbon(x + 0.16, y, 0.0) + ribbon(x - 0.14, y * 0.95, 2.4) * 0.85;
  a *= smoothstep(0.0, 0.12, y) * pow(1.0 - y, 1.3) * smoothstep(1.0, 0.7, abs(x));
  gl_FragColor = vec4(vec3(0.93, 0.9, 0.86), a * 0.42);
}`,
  })
}

/** Display (sRGB) values of a CSS colour, untouched by colour management: these shaders write straight to the screen. */
export function disp(c: THREE.ColorRepresentation) {
  const o = { r: 0, g: 0, b: 0 }
  new THREE.Color(c).getRGB(o, THREE.SRGBColorSpace)
  return new THREE.Vector3(o.r, o.g, o.b)
}
