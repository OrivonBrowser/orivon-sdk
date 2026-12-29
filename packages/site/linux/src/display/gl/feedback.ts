// A program may read the depth buffer it is drawing against while nothing writes it, as deferred shading and soft
// particles do; WebGL refuses every such draw. The draw reads a copy instead, made again only after the depth changed.
import { OP } from './gen/ops.ts'
import type { Ctx, Group, Say } from './group.ts'
import type { Args, Table } from './wire.ts'

const SAMPLERS = new Set([0x8b5e, 0x8b62, 0x8dca, 0x8dd2])   // sampler2D, sampler2DShadow, isampler2D, usampler2D
const DEPTH = 0x8d00, DEPTH_STENCIL = 0x821a

interface Copy { texture: WebGLTexture, framebuffer: WebGLFramebuffer, width: number, height: number, format: number, at: number }
interface Seen {
  /** Textures that have been a depth attachment: draws are looked at only once there is one. */
  attached: WeakSet<WebGLTexture>
  sizes: WeakMap<WebGLTexture, [number, number]>
  copies: WeakMap<WebGLTexture, Copy>
  /** The texture units each program's samplers read, asked once until an integer uniform is set. */
  units: WeakMap<WebGLProgram, number[]>
  /** Moves at every call that may write a depth buffer. */
  written: number
  any: boolean
}
const groups = new WeakMap<Group, Seen>()
function of (group: Group): Seen {
  let s = groups.get(group)
  if (s === undefined) { s = { attached: new WeakSet(), sizes: new WeakMap(), copies: new WeakMap(), units: new WeakMap(), written: 0, any: false }; groups.set(group, s) }
  return s
}

function units (s: Seen, gl: WebGL2RenderingContext, program: WebGLProgram): number[] {
  let found = s.units.get(program)
  if (found === undefined) {
    found = []
    for (let i = 0; i < (gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number); i++) {
      const info = gl.getActiveUniform(program, i)
      if (info === null || !SAMPLERS.has(info.type) || info.size !== 1) continue
      const at = gl.getUniformLocation(program, info.name)
      if (at !== null) found.push(gl.getUniform(program, at) as number)
    }
    s.units.set(program, found)
  }
  return found
}

function format (gl: WebGL2RenderingContext): number {
  const get = (name: number): number => gl.getFramebufferAttachmentParameter(gl.DRAW_FRAMEBUFFER, gl.DEPTH_ATTACHMENT, name) as number
  const bits = get(gl.FRAMEBUFFER_ATTACHMENT_DEPTH_SIZE), float = get(gl.FRAMEBUFFER_ATTACHMENT_COMPONENT_TYPE) === gl.FLOAT
  const stencil = gl.getFramebufferAttachmentParameter(gl.DRAW_FRAMEBUFFER, gl.STENCIL_ATTACHMENT, gl.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE) !== gl.NONE
  if (float) return stencil ? gl.DEPTH32F_STENCIL8 : gl.DEPTH_COMPONENT32F
  return stencil ? gl.DEPTH24_STENCIL8 : bits === 16 ? gl.DEPTH_COMPONENT16 : gl.DEPTH_COMPONENT24
}

/** The copy of the depth that `texture` holds, up to date. The draw framebuffer is the one it is attached to. */
function copy (s: Seen, gl: WebGL2RenderingContext, texture: WebGLTexture, unit: number): WebGLTexture | undefined {
  const size = s.sizes.get(texture)
  if (size === undefined) return undefined
  const [width, height] = size, internal = format(gl)
  let made = s.copies.get(texture)
  if (made !== undefined && made.width === width && made.height === height && made.format === internal && made.at === s.written) return made.texture
  const draw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) as WebGLFramebuffer, read = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null
  const attachment = internal === gl.DEPTH24_STENCIL8 || internal === gl.DEPTH32F_STENCIL8 ? DEPTH_STENCIL : DEPTH
  if (made === undefined || made.width !== width || made.height !== height || made.format !== internal) {
    if (made !== undefined) { gl.deleteTexture(made.texture); gl.deleteFramebuffer(made.framebuffer) }
    made = { texture: gl.createTexture(), framebuffer: gl.createFramebuffer(), width, height, format: internal, at: -1 }
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, made.texture)
    gl.texStorage2D(gl.TEXTURE_2D, 1, internal, width, height)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, made.framebuffer)
    gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, attachment, gl.TEXTURE_2D, made.texture, 0)
    s.copies.set(texture, made)
  }
  const scissor = gl.isEnabled(gl.SCISSOR_TEST)
  gl.disable(gl.SCISSOR_TEST)
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, draw); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, made.framebuffer)
  gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.DEPTH_BUFFER_BIT, gl.NEAREST)
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, read); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, draw)
  if (scissor) gl.enable(gl.SCISSOR_TEST)
  made.at = s.written
  return made.texture
}

/** Binds copies where the draw would read what it is drawing against; the answer puts the textures back. */
function apart (s: Seen, c: Ctx): (() => void) | undefined {
  const gl = c.gl
  if (gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) === null) return undefined
  if (gl.getFramebufferAttachmentParameter(gl.DRAW_FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE) !== gl.TEXTURE) return undefined
  const attached = gl.getFramebufferAttachmentParameter(gl.DRAW_FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.FRAMEBUFFER_ATTACHMENT_OBJECT_NAME) as WebGLTexture
  const program = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram | null
  // A draw that writes the depth it reads is undefined in OpenGL ES too.
  if (program === null || (gl.isEnabled(gl.DEPTH_TEST) && gl.getParameter(gl.DEPTH_WRITEMASK) === true)) return undefined
  const active = gl.getParameter(gl.ACTIVE_TEXTURE) as number, moved: number[] = []
  for (const unit of units(s, gl, program)) {
    gl.activeTexture(gl.TEXTURE0 + unit)
    if (gl.getParameter(gl.TEXTURE_BINDING_2D) !== attached) continue
    const made = copy(s, gl, attached, unit)
    if (made === undefined) continue
    // Read with the texture's own filters where no sampler object says otherwise.
    const own = [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER, gl.TEXTURE_COMPARE_MODE, gl.TEXTURE_COMPARE_FUNC].map(p => [p, gl.getTexParameter(gl.TEXTURE_2D, p) as number] as const)
    gl.bindTexture(gl.TEXTURE_2D, made)
    for (const [p, v] of own) gl.texParameteri(gl.TEXTURE_2D, p, p === gl.TEXTURE_MIN_FILTER && v !== gl.LINEAR ? gl.NEAREST : v)
    moved.push(unit)
  }
  gl.activeTexture(active)
  if (moved.length === 0) return undefined
  return () => {
    const now = gl.getParameter(gl.ACTIVE_TEXTURE) as number
    for (const unit of moved) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, attached) }
    gl.activeTexture(now)
  }
}

export function feedbackCalls (t: Table, say: Say): void {
  const wrap = (op: number, run: (c: Ctx, a: Args, call: () => void | Promise<void>) => void | Promise<void>): void => {
    const entry = t[op]
    if (entry !== undefined) t[op] = { words: entry.words, run: (c, a) => run(c, a, () => entry.run(c, a)) }
  }
  const sized = (op: number): void => {
    wrap(op, (c, a, call) => {
      const done = call()
      if (a.u(0) === c.gl.TEXTURE_2D && (op === OP.glTexStorage2D || a.i(1) === 0)) {
        const texture = c.gl.getParameter(c.gl.TEXTURE_BINDING_2D) as WebGLTexture | null
        if (texture !== null) of(c.group).sizes.set(texture, [a.i(3), a.i(4)])
      }
      return done
    })
  }
  sized(OP.glTexImage2D); sized(OP.glTexStorage2D)
  wrap(OP.glFramebufferTexture2D, (c, a, call) => {
    const done = call(), attachment = a.u(1)
    const texture = c.group.objects.texture.get(a.u(3)) as WebGLTexture | undefined
    if (texture !== undefined && (attachment === DEPTH || attachment === DEPTH_STENCIL)) { const s = of(c.group); s.attached.add(texture); s.any = true }
    return done
  })
  for (const op of [OP.glClear, OP.glClearBufferfv, OP.glClearBufferiv, OP.glBlitFramebuffer, OP.glTexImage2D, OP.glTexSubImage2D])
    wrap(op, (c, _, call) => { of(c.group).written++; return call() })
  wrap(OP.glLinkProgram, (c, a, call) => {
    const program = c.group.objects.program.get(a.u(0)) as WebGLProgram | undefined
    if (program !== undefined) of(c.group).units.delete(program)
    return call()
  })
  for (const op of [OP.glUniform1i, OP.glUniform1iv])
    wrap(op, (c, _, call) => {
      const s = of(c.group), program = s.any ? c.gl.getParameter(c.gl.CURRENT_PROGRAM) as WebGLProgram | null : null
      if (program !== null) s.units.delete(program)
      return call()
    })
  for (const op of [OP.glDrawArrays, OP.glDrawArraysInstanced, OP.glDrawElements, OP.glDrawElementsInstanced])
    wrap(op, (c, _, call) => {
      const s = of(c.group)
      if (!s.any) return call()
      const back = apart(s, c)
      if (back !== undefined) say('glDraw*: a depth texture is read while it is drawn against, which WebGL refuses: a copy of it is read')
      const done = call()
      if (c.gl.isEnabled(c.gl.DEPTH_TEST) && c.gl.getParameter(c.gl.DEPTH_WRITEMASK) === true) s.written++
      back?.()
      return done
    })
}
