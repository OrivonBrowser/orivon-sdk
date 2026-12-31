// What framebuffer 0 stands for: the drawing buffer of a share group's WebGL context for its first surface, and a
// framebuffer of the surface's own for any other, or for all where they are multisampled.
import { OP } from './gen/ops.ts'
import type { Ctx, Group, Surface } from './group.ts'
import { charge, OUT_OF_MEMORY, release } from './memory.ts'

export const READ_FRAMEBUFFER = 0x8ca8, DRAW_FRAMEBUFFER = 0x8ca9

/** A framebuffer of the surface's own, for a surface that is not the canvas's drawing buffer. */
export function backOf (surface: Surface, group: Group): NonNullable<Surface['back']> {
  const gl = group.gl, old = surface.back
  if (old !== undefined && old.group === group && old.width === surface.width && old.height === surface.height) return old
  if (old !== undefined) dropBack(surface)
  const w = Math.max(1, surface.width), h = Math.max(1, surface.height)
  const samples = Math.min(group.attributes.samples, Math.max(0, ...Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER, group.attributes.alpha ? gl.RGBA8 : gl.RGB8, gl.SAMPLES) as Int32Array | null ?? [])))
  const storage = (format: number): void => { gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h) }
  // Colour and depth, four bytes each.
  if (!charge(group, surface, 'back', w * h * 8 * Math.max(1, samples))) throw new Error('a surface is past the bound of the card\'s memory')
  const fbo = gl.createFramebuffer(), color = gl.createRenderbuffer(), depth = gl.createRenderbuffer()
  const bound = gl.getParameter(gl.RENDERBUFFER_BINDING) as WebGLRenderbuffer | null
  const draw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbo)
  gl.bindRenderbuffer(gl.RENDERBUFFER, color)
  storage(group.attributes.alpha ? gl.RGBA8 : gl.RGB8)
  gl.framebufferRenderbuffer(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color)
  if (group.attributes.depth || group.attributes.stencil) {
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth)
    storage(gl.DEPTH24_STENCIL8)
    gl.framebufferRenderbuffer(gl.DRAW_FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, depth)
  }
  gl.bindRenderbuffer(gl.RENDERBUFFER, bound)
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, draw)
  surface.back = { fbo, color, depth, width: surface.width, height: surface.height, group }
  return surface.back
}

export function dropBack (surface: Surface): void {
  const b = surface.back
  if (b === undefined) return
  release(b.group, surface)
  b.group.gl.deleteFramebuffer(b.fbo); b.group.gl.deleteRenderbuffer(b.color); b.group.gl.deleteRenderbuffer(b.depth)
  if (b.flat !== undefined) { b.group.gl.deleteFramebuffer(b.flat.fbo); b.group.gl.deleteRenderbuffer(b.flat.color) }
  delete surface.back
}

/** WebGL reads no pixels of a multisampled framebuffer, where OpenGL ES does of framebuffer 0: `call` reads its resolved picture. */
export function reading (c: Ctx, call: () => void | Promise<void>): void | Promise<void> {
  const gl = c.gl, back = c.read?.back
  if (c.group.attributes.samples === 0 || back === undefined || gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) !== back.fbo) return call()
  const draw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null, scissor = gl.isEnabled(gl.SCISSOR_TEST)
  const w = Math.max(1, back.width), h = Math.max(1, back.height)
  if (back.flat === undefined) {
    const bound = gl.getParameter(gl.RENDERBUFFER_BINDING) as WebGLRenderbuffer | null
    back.flat = { fbo: gl.createFramebuffer(), color: gl.createRenderbuffer() }
    gl.bindRenderbuffer(gl.RENDERBUFFER, back.flat.color)
    gl.renderbufferStorage(gl.RENDERBUFFER, c.group.attributes.alpha ? gl.RGBA8 : gl.RGB8, w, h)
    gl.bindRenderbuffer(gl.RENDERBUFFER, bound)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, back.flat.fbo)
    gl.framebufferRenderbuffer(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, back.flat.color)
  } else gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, back.flat.fbo)
  gl.disable(gl.SCISSOR_TEST)
  gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST)
  if (scissor) gl.enable(gl.SCISSOR_TEST)
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, draw); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, back.flat.fbo)
  const done = call()
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, back.fbo)
  return done
}

/** What framebuffer 0 is for `surface` in its group: the drawing buffer (null) or the surface's own. */
export function zero (surface: Surface | undefined, group: Group): WebGLFramebuffer | null {
  if (surface === undefined || surface === group.primary) return null
  return backOf(surface, group).fbo
}

export function resizeCanvas (group: Group, width: number, height: number): void {
  const w = Math.max(1, width), h = Math.max(1, height)
  // Two buffers of colour and one of depth.
  if (!charge(group, group.canvas, 'screen', w * h * 12)) {
    group.on?.fail(OUT_OF_MEMORY)
    return
  }
  if (group.canvas.width !== w) group.canvas.width = w
  if (group.canvas.height !== h) group.canvas.height = h
}

/** The drawing buffer stops being any surface's: what is in it of the frame being drawn goes to that surface's own. */
export function split (group: Group): void {
  const old = group.primary
  group.split = true
  group.primary = group.primaryBy = undefined
  if (old === undefined) return
  const gl = group.gl, back = backOf(old, group), scissor = gl.isEnabled(gl.SCISSOR_TEST)
  const read = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null
  const draw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null
  gl.disable(gl.SCISSOR_TEST)
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, back.fbo)
  gl.blitFramebuffer(0, 0, old.width, old.height, 0, 0, old.width, old.height, gl.COLOR_BUFFER_BIT, gl.NEAREST)
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, read); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, draw)
  if (scissor) gl.enable(gl.SCISSOR_TEST)
}

/** Framebuffer 0, where the context has it bound, is that of its surfaces now. */
export function rebind (c: Ctx): void {
  const gl = c.gl
  for (const [target, surface] of [[DRAW_FRAMEBUFFER, c.draw], [READ_FRAMEBUFFER, c.read]] as const) {
    const bound = c.state.get(OP.glBindFramebuffer * 0x400000 + target)?.words[1] ?? 0
    if (bound === 0) gl.bindFramebuffer(target, zero(surface, c.group))
  }
}
