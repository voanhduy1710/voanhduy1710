/**
 * For scripts/desk-check.ts, loaded before the page: gives the desk's canvas the antialiasing of an Android phone.
 *
 * Phones draw in tiles, and Chrome there uses EXT_multisampled_render_to_texture. When the drawing of a frame is interrupted (GenerateMipmap,
 * a copy into a texture), the samples of a pixel are thrown away, and what is drawn next behaves "as if all samples within a pixel have
 * the value most recently written". Chrome on a PC cannot be switched to that. So the desk is drawn into a multisampled buffer of our own
 * here, and at every interruption all samples of a pixel are made equal, colour and depth.
 *
 * In:  window.deskGl = { every?: true (interrupts before every draw call), off?: true (never), look?: [x, y] (a point on the page, CSS pixels) }
 * Out: window.deskGl.uploads = one entry per picture sent to the chip: whether it came in the middle of a frame;
 *      window.deskGl.light = one entry per frame: the brightness at `look`.
 */
;(() => {
  const opts = (window.deskGl = { ...window.deskGl, uploads: [], light: [] })
  const proto = WebGL2RenderingContext.prototype
  const gl0 = {}
  for (const k of ['bindFramebuffer', 'clear', 'drawElements', 'drawElementsInstanced', 'drawArrays', 'generateMipmap']) gl0[k] = proto[k]
  const isDesk = (canvas) => !!canvas.closest?.('.desk-canvas')
  const getContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (type, attrs) {
    return getContext.call(this, type, type === 'webgl2' && isDesk(this) ? { ...attrs, antialias: false } : attrs)
  }

  const shader = (gl, type, source) => {
    const s = gl.createShader(type)
    gl.shaderSource(s, `#version 300 es\n${source}`)
    gl.compileShader(s)
    return s
  }
  /** The buffers: `many` with four samples a pixel, `one` with one. */
  const kept = new WeakMap()
  function buffers(gl) {
    const b = kept.get(gl) ?? {}
    const { width: w, height: h } = gl.canvas
    if (b.w === w && b.h === h) return b
    const before = [gl.getParameter(gl.RENDERBUFFER_BINDING), gl.getParameter(gl.TEXTURE_BINDING_2D), gl.getParameter(gl.CURRENT_PROGRAM)]
    for (const x of b.stores ?? []) gl.deleteRenderbuffer(x)
    for (const x of b.pictures ?? []) gl.deleteTexture(x)
    b.many ??= gl.createFramebuffer()
    b.one ??= gl.createFramebuffer()
    const parts = [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]
    gl0.bindFramebuffer.call(gl, gl.FRAMEBUFFER, b.many)
    b.stores = parts.map(([format, at]) => {
      const r = gl.createRenderbuffer()
      gl.bindRenderbuffer(gl.RENDERBUFFER, r)
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, format, w, h)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r)
      return r
    })
    gl0.bindFramebuffer.call(gl, gl.FRAMEBUFFER, b.one)
    b.pictures = parts.map(([format, at]) => {
      const t = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, at, gl.TEXTURE_2D, t, 0)
      return t
    })
    if (!b.program) {
      b.program = gl.createProgram()
      gl.attachShader(b.program, shader(gl, gl.VERTEX_SHADER, 'void main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }'))
      gl.attachShader(b.program, shader(gl, gl.FRAGMENT_SHADER, 'precision highp float; uniform highp sampler2D uColour, uDepth; out vec4 o; void main() { ivec2 p = ivec2(gl_FragCoord.xy); o = texelFetch(uColour, p, 0); gl_FragDepth = texelFetch(uDepth, p, 0).r; }'))
      gl.linkProgram(b.program)
      gl.useProgram(b.program)
      gl.uniform1i(gl.getUniformLocation(b.program, 'uColour'), 0)
      gl.uniform1i(gl.getUniformLocation(b.program, 'uDepth'), 1)
      b.points = gl.createVertexArray()
    }
    gl.bindRenderbuffer(gl.RENDERBUFFER, before[0])
    gl.bindTexture(gl.TEXTURE_2D, before[1])
    gl.useProgram(before[2])
    kept.set(gl, Object.assign(b, { w, h }))
    return b
  }

  /** Copies one buffer into another and leaves the first one bound. */
  function copy(gl, b, from, to, bits) {
    gl0.bindFramebuffer.call(gl, gl.READ_FRAMEBUFFER, from)
    gl0.bindFramebuffer.call(gl, gl.DRAW_FRAMEBUFFER, to)
    for (const bit of bits) gl.blitFramebuffer(0, 0, b.w, b.h, 0, 0, b.w, b.h, bit, gl.NEAREST)
    gl0.bindFramebuffer.call(gl, gl.FRAMEBUFFER, from)
  }

  /** The interruption: one value per pixel is put away, and all samples come back with that. */
  function interrupt(gl, b) {
    const switches = [gl.BLEND, gl.CULL_FACE, gl.DEPTH_TEST, gl.SCISSOR_TEST, gl.STENCIL_TEST, gl.POLYGON_OFFSET_FILL].map((c) => [c, gl.isEnabled(c)])
    const [program, points, unit, view, func, depthMask, colorMask] = [gl.CURRENT_PROGRAM, gl.VERTEX_ARRAY_BINDING, gl.ACTIVE_TEXTURE, gl.VIEWPORT, gl.DEPTH_FUNC, gl.DEPTH_WRITEMASK, gl.COLOR_WRITEMASK].map((p) => gl.getParameter(p))
    for (const [c] of switches) gl.disable(c)
    gl.colorMask(true, true, true, true)
    gl.depthMask(true)
    copy(gl, b, b.many, b.one, [gl.COLOR_BUFFER_BIT, gl.DEPTH_BUFFER_BIT])
    gl.viewport(0, 0, b.w, b.h)
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.ALWAYS)
    gl.useProgram(b.program)
    gl.bindVertexArray(b.points)
    const bound = b.pictures.map((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i)
      const was = [gl.getParameter(gl.TEXTURE_BINDING_2D), gl.getParameter(gl.SAMPLER_BINDING)]
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.bindSampler(i, null)
      return was
    })
    gl0.drawArrays.call(gl, gl.TRIANGLES, 0, 3)
    bound.forEach(([t, sampler], i) => {
      gl.activeTexture(gl.TEXTURE0 + i)
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.bindSampler(i, sampler)
    })
    gl.activeTexture(unit)
    gl.useProgram(program)
    gl.bindVertexArray(points)
    gl.viewport(...view)
    gl.depthFunc(func)
    gl.depthMask(depthMask)
    gl.colorMask(...colorMask)
    for (const [c, on] of switches) if (on) gl.enable(c)
      else gl.disable(c)
  }

  /** The page's own drawing, sent to our buffer instead of the canvas. */
  let frame = null
  const elsewhere = new WeakSet()
  proto.bindFramebuffer = function (target, buffer) {
    if (!isDesk(this.canvas)) return gl0.bindFramebuffer.call(this, target, buffer)
    if (buffer) elsewhere.add(this)
    else elsewhere.delete(this)
    gl0.bindFramebuffer.call(this, target, buffer ?? buffers(this).many)
  }
  function begin(gl) {
    if (!isDesk(gl.canvas) || elsewhere.has(gl)) return null
    const b = buffers(gl)
    gl0.bindFramebuffer.call(gl, gl.FRAMEBUFFER, b.many)
    return (frame ??= { gl, b, drawn: 0 })
  }
  proto.clear = function (bits) {
    begin(this)
    gl0.clear.call(this, bits)
  }
  for (const k of ['drawElements', 'drawElementsInstanced', 'drawArrays']) {
    proto[k] = function (...args) {
      const f = begin(this)
      if (f && f.drawn++ > 0 && opts.every) interrupt(this, f.b)
      gl0[k].apply(this, args)
    }
  }
  proto.generateMipmap = function (target) {
    gl0.generateMipmap.call(this, target)
    if (!isDesk(this.canvas)) return
    const middle = !!frame?.drawn
    opts.uploads.push(middle)
    if (middle && !opts.off) interrupt(this, frame.b)
  }

  // The end of a frame: to the canvas with it.
  const next = window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame = (run) =>
    next((t) => {
      run(t)
      if (!frame) return
      const { gl, b } = frame
      frame = null
      const cut = gl.isEnabled(gl.SCISSOR_TEST)
      gl.disable(gl.SCISSOR_TEST)
      copy(gl, b, b.many, null, [gl.COLOR_BUFFER_BIT])
      if (opts.look) {
        const px = new Uint8Array(6 * 6 * 4)
        const k = b.w / gl.canvas.clientWidth
        gl0.bindFramebuffer.call(gl, gl.READ_FRAMEBUFFER, null)
        gl.readPixels(Math.round(opts.look[0] * k) - 3, b.h - Math.round(opts.look[1] * k) - 3, 6, 6, gl.RGBA, gl.UNSIGNED_BYTE, px)
        gl0.bindFramebuffer.call(gl, gl.READ_FRAMEBUFFER, b.many)
        opts.light.push(Math.round(px.reduce((sum, v, i) => (i % 4 === 3 ? sum : sum + v), 0) / 108))
      }
      if (cut) gl.enable(gl.SCISSOR_TEST)
    })
})()
