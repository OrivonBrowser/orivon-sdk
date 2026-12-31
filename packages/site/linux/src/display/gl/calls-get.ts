// The Get record: what a program asks of WebGL, answered as numbers and a text.
import { OP } from './gen/ops.ts'
import { GET, IS } from './get-kinds.ts'
import type { Ctx, Kind, Say } from './group.ts'
import { breathe, type Args, type Table } from './wire.ts'
import { doomed, linkLog, uniformLocation } from './calls-program.ts'
import { askedLocation } from './aliasing.ts'
import { rangeAsked } from './blocks.ts'
import { swizzleOf } from './swizzle.ts'
import { sourceOf } from './derivatives.ts'
import { extensionsFor } from './extensions.ts'

export interface Answer { numbers: number[], text?: string }
export type Reply = (answer: Answer) => void

const IS_KIND: Record<number, Kind> = {
  [IS.BUFFER]: 'buffer', [IS.TEXTURE]: 'texture', [IS.FRAMEBUFFER]: 'framebuffer', [IS.RENDERBUFFER]: 'renderbuffer', [IS.SHADER]: 'shader',
  [IS.PROGRAM]: 'program', [IS.SAMPLER]: 'sampler', [IS.QUERY]: 'query', [IS.VERTEX_ARRAY]: 'vertexArray', [IS.TRANSFORM_FEEDBACK]: 'transformFeedback', [IS.SYNC]: 'sync',
}

/** A value of getParameter and its like as numbers. */
function numbers (c: Ctx, v: unknown): number[] {
  if (typeof v === 'number') return [v]
  if (typeof v === 'boolean') return [v ? 1 : 0]
  if (v === null || v === undefined) return [0]
  if (Array.isArray(v) || ArrayBuffer.isView(v)) return Array.from(v as ArrayLike<number | boolean>, Number)
  if (v === c.defaultVertexArray) return [0]
  return [c.group.name(v)]
}


const linked = (gl: WebGL2RenderingContext, p: WebGLProgram): number => gl.getProgramParameter(p, gl.LINK_STATUS) === true ? 1 : 0
/** A string's length as GL counts it: bytes, with the one that ends it; none is 0. */
// The browser's info log may end in a NUL of its own, which the program's copy of it stops at.
export const size = (s: string | null): number => {
  const text = s?.split('\0')[0] ?? ''
  return text === '' ? 0 : new TextEncoder().encode(text).length + 1
}

function programParameter (c: Ctx, program: WebGLProgram, pname: number): number[] {
  const gl = c.gl
  const longest = (count: number, name: (i: number) => string | undefined): number => Array.from({ length: count }, (_, i) => size(name(i) ?? '')).reduce((a, b) => Math.max(a, b), 0)
  if (pname === 0x8b84) return [size(linkLog(c, program))]
  if (pname === 0x8b87) return [longest(gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number, i => gl.getActiveUniform(program, i)?.name)]
  if (pname === 0x8b8a) return [longest(gl.getProgramParameter(program, gl.ACTIVE_ATTRIBUTES) as number, i => gl.getActiveAttrib(program, i)?.name)]
  if (pname === 0x8c76) return [longest(gl.getProgramParameter(program, gl.TRANSFORM_FEEDBACK_VARYINGS) as number, i => gl.getTransformFeedbackVarying(program, i)?.name)]
  if (pname === 0x8a35) return [longest(gl.getProgramParameter(program, gl.ACTIVE_UNIFORM_BLOCKS) as number, i => gl.getActiveUniformBlockName(program, i) ?? '')]
  // PROGRAM_BINARY_LENGTH and PROGRAM_BINARY_RETRIEVABLE_HINT: WebGL has no program binaries.
  if (pname === 0x8741 || pname === 0x8257) return [0]
  return numbers(c, gl.getProgramParameter(program, pname))
}

export function getCalls (t: Table, reply: Reply, say: Say): void {
  t[OP.Get] = {
    words: 6,
    run: async (c, a) => {
      const answer = await get(c, a, say)
      reply(answer)
    },
  }
}

/** Which buffer is read or drawn, where the program's framebuffer is 0: WebGL may say BACK for every draw buffer, and a surface with a framebuffer of its own says COLOR_ATTACHMENT0. */
function ofDefault (c: Ctx, pname: number): number[] | undefined {
  const gl = c.gl, read = pname === gl.READ_BUFFER, surface = read ? c.read : c.draw
  const bound: unknown = gl.getParameter(read ? gl.READ_FRAMEBUFFER_BINDING : gl.DRAW_FRAMEBUFFER_BINDING)
  if (bound !== null && bound !== surface?.back?.fbo) return undefined
  if (!read && pname !== gl.DRAW_BUFFER0) return [gl.NONE]
  return gl.getParameter(pname) === gl.NONE ? [gl.NONE] : [gl.BACK]
}

/** What framebuffer 0 has, where it is a framebuffer of the surface's own. */
function ofSurface (c: Ctx, target: number, attachment: number, pname: number): Answer | undefined {
  const gl = c.gl, read = target === gl.READ_FRAMEBUFFER, back = (read ? c.read : c.draw)?.back
  if (back === undefined || gl.getParameter(read ? gl.READ_FRAMEBUFFER_BINDING : gl.DRAW_FRAMEBUFFER_BINDING) !== back.fbo) return undefined
  const at = attachment === gl.BACK ? gl.COLOR_ATTACHMENT0 : attachment === gl.DEPTH ? gl.DEPTH_ATTACHMENT : attachment === gl.STENCIL ? gl.STENCIL_ATTACHMENT : 0
  if (at === 0) { c.fail(gl.INVALID_ENUM); return { numbers: [] } }
  const seen = gl.getFramebufferAttachmentParameter(target, at, pname) as number
  return { numbers: [pname === gl.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE && seen !== gl.NONE ? gl.FRAMEBUFFER_DEFAULT : seen] }
}

const restart = (c: Ctx): number => c.state.get(OP.glEnable * 0x400000 + 0x8d69)?.op === OP.glEnable ? 1 : 0

async function get (c: Ctx, a: Args, say: Say): Promise<Answer> {
  const gl = c.gl, kind = a.u(0), x = a.u(1), y = a.u(2), z = a.u(3)
  const text = (): string => new TextDecoder().decode(a.here(6, a.u(4)).slice())
  const one = (n: number): Answer => ({ numbers: [n] })
  switch (kind) {
    case GET.PARAM: {
      if (x === 0x8d69) return one(restart(c))
      if (x === 0x86a3) return { numbers: Array.from(gl.getParameter(x) as ArrayLike<number>) }
      if (x === 0x86a2) return one((gl.getParameter(gl.COMPRESSED_TEXTURE_FORMATS) as Uint32Array).length)
      const v: unknown = gl.getParameter(x)
      // WebGL takes VENDOR and its like here; OpenGL ES gives a number for none of them.
      if (typeof v === 'string') { c.fail(gl.INVALID_ENUM); return { numbers: [] } }
      if (x === gl.READ_BUFFER || (x >= gl.DRAW_BUFFER0 && x <= gl.DRAW_BUFFER15)) return { numbers: ofDefault(c, x) ?? numbers(c, v) }
      // A surface with a framebuffer of its own is framebuffer 0 to the program.
      if ((x === gl.FRAMEBUFFER_BINDING || x === gl.READ_FRAMEBUFFER_BINDING) && v !== null && (v === c.draw?.back?.fbo || v === c.read?.back?.fbo)) return one(0)
      return { numbers: numbers(c, v) }
    }
    case GET.INDEXED: return x === gl.UNIFORM_BUFFER_SIZE ? one(rangeAsked(c, y)) : { numbers: numbers(c, gl.getIndexedParameter(x, y)) }
    case GET.ERROR: {
      const mine = c.error
      c.error = 0
      return one(mine !== 0 ? mine : gl.getError())
    }
    case GET.SHADER: {
      const s = c.shader(x)
      if (y === 0x8b80 && doomed.has(s)) return one(1)
      if (y === 0x8b88) { const src = sourceOf(gl, s); return { numbers: [size(src)], text: src } }
      if (y === 0x8b84) return one(size(gl.getShaderInfoLog(s)))
      return { numbers: numbers(c, gl.getShaderParameter(s, y)) }
    }
    case GET.PROGRAM: {
      const p = c.program(x)
      return y === 0x8b80 && doomed.has(p) ? one(1) : { numbers: programParameter(c, p, y) }
    }
    case GET.SHADER_LOG: return { numbers: [], text: gl.getShaderInfoLog(c.shader(x)) ?? '' }
    case GET.PROGRAM_LOG: return { numbers: [], text: linkLog(c, c.program(x)) }
    // With a location goes whether the program is linked: the library keeps the answer only then.
    case GET.UNIFORM_LOCATION: {
      const p = c.program(x), at = uniformLocation(c, p, text())
      return { numbers: [at, linked(gl, p)] }
    }
    case GET.ATTRIB_LOCATION: {
      const p = c.program(x), name = text(), real = gl.getAttribLocation(p, name)
      return { numbers: [real < 0 ? real : askedLocation(p, name) ?? real, linked(gl, p)] }
    }
    case GET.FRAG_LOCATION: return one(gl.getFragDataLocation(c.program(x), text()))
    case GET.ACTIVE_UNIFORM: case GET.ACTIVE_ATTRIB: case GET.TF_VARYING: {
      const p = c.program(x)
      const info = kind === GET.ACTIVE_UNIFORM ? gl.getActiveUniform(p, y) : kind === GET.ACTIVE_ATTRIB ? gl.getActiveAttrib(p, y) : gl.getTransformFeedbackVarying(p, y)
      if (info === null) { c.fail(gl.INVALID_VALUE); return { numbers: [] } }
      return { numbers: [info.size, info.type], text: info.name }
    }
    case GET.UNIFORM: {
      const p = c.program(x), l = c.location(y | 0)
      return l === null ? { numbers: [] } : { numbers: numbers(c, gl.getUniform(p, l)) }
    }
    case GET.TEX_PARAM: return { numbers: numbers(c, swizzleOf(gl, x, y) ?? gl.getTexParameter(x, y)) }
    case GET.RENDERBUFFER_PARAM: return { numbers: numbers(c, gl.getRenderbufferParameter(x, y)) }
    case GET.ATTACHMENT: return ofSurface(c, x, y, z) ?? { numbers: numbers(c, gl.getFramebufferAttachmentParameter(x, y, z)) }
    case GET.FRAMEBUFFER_STATUS: {
      const status = gl.checkFramebufferStatus(x)
      // An enum of OpenGL ES 2, which ES 3.0 no longer has a reason for.
      if (status === gl.FRAMEBUFFER_INCOMPLETE_DIMENSIONS) say('glCheckFramebufferStatus: a framebuffer with pictures of different sizes is not supported: WebGL draws to none')
      return one(status)
    }
    case GET.CURRENT_ATTRIB: return { numbers: numbers(c, gl.getVertexAttrib(x, gl.CURRENT_VERTEX_ATTRIB)) }
    case GET.PRECISION: {
      const f = gl.getShaderPrecisionFormat(x, y)
      return { numbers: f === null ? [] : [f.rangeMin, f.rangeMax, f.precision] }
    }
    case GET.SAMPLER_PARAM: {
      const s = c.sampler(x)
      return s === null ? { numbers: [] } : { numbers: numbers(c, gl.getSamplerParameter(s, y)) }
    }
    case GET.INTERNALFORMAT: {
      if (z !== gl.SAMPLES && z !== 0x9380) { c.fail(gl.INVALID_ENUM); return { numbers: [] } }
      const samples = gl.getInternalformatParameter(x, y, gl.SAMPLES) as Int32Array | null
      if (samples === null) return { numbers: [] }
      return { numbers: z === 0x9380 ? [samples.length] : Array.from(samples) }
    }
    case GET.SYNC_STATUS: {
      const s = c.objects.sync.get(x) as WebGLSync | undefined
      return s === undefined ? { numbers: [] } : { numbers: numbers(c, gl.getSyncParameter(s, y)) }
    }
    case GET.WAIT_SYNC: return one(await wait(c, x, y, z))
    case GET.QUERY: return { numbers: numbers(c, gl.getQuery(x, y)) }
    case GET.QUERY_OBJECT: {
      const q = c.query(x)
      if (q === null) return { numbers: [] }
      // A query never ended has no result to wait for.
      if (!c.group.ended.has(q)) { c.fail(gl.INVALID_OPERATION); return { numbers: [] } }
      // A result comes only once the Worker has been idle: wait for it where the program asked for the value.
      await breathe()
      const end = performance.now() + 10000
      while (y === gl.QUERY_RESULT && gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) !== true && !gl.isContextLost() && performance.now() < end) await new Promise(r => setTimeout(r, 1))
      return { numbers: numbers(c, gl.getQueryParameter(q, y)) }
    }
    case GET.UNIFORM_INDICES: return { numbers: Array.from(gl.getUniformIndices(c.program(x), text().split('\n')) ?? []) }
    case GET.ACTIVE_UNIFORMS: {
      const indices = Array.from(new Uint32Array(a.here(6, a.u(4)).slice().buffer))
      const p = c.program(x)
      if (y === 0x8a39) return { numbers: indices.map(i => size(gl.getActiveUniform(p, i)?.name ?? '')) }
      return { numbers: numbers(c, gl.getActiveUniforms(p, indices, y)) }
    }
    case GET.BLOCK_INDEX: return one(gl.getUniformBlockIndex(c.program(x), text()))
    case GET.BLOCK_PARAM: {
      const p = c.program(x)
      if (z === 0x8a41) return one(size(gl.getActiveUniformBlockName(p, y)))
      return { numbers: numbers(c, gl.getActiveUniformBlockParameter(p, y, z)) }
    }
    case GET.BLOCK_NAME: return { numbers: [], text: gl.getActiveUniformBlockName(c.program(x), y) ?? '' }
    case GET.ATTACHED_SHADERS: return { numbers: (gl.getAttachedShaders(c.program(x)) ?? []).map(s => c.group.name(s)) }
    case GET.IS: {
      const object = c.objects[IS_KIND[x] ?? 'buffer'].get(y)
      return one(object !== undefined ? 1 : 0)
    }
    case GET.IS_ENABLED: return one(x === 0x8d69 ? restart(c) : gl.isEnabled(x) ? 1 : 0)
    case GET.EXTENSIONS: return { numbers: [], text: extensionsFor(gl).join(' ') }
    case GET.FINISH: {
      gl.finish()
      // The results of queries ended before this are there when it returns, as glFinish promises.
      const from = performance.now(), end = from + 1000
      do {
        await turn(from)
        for (const q of c.group.unread) if (!gl.isQuery(q) || gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) === true) c.group.unread.delete(q)
      } while (c.group.unread.size > 0 && performance.now() < end && !gl.isContextLost())
      return { numbers: [] }
    }
    default: return { numbers: [] }
  }
}

/** The turns of a wait: at once for what is about to come, then a millisecond or more apart, for the Worker is the screen's too. */
const turn = async (from: number): Promise<void> => {
  await (performance.now() - from < 2 ? breathe() : new Promise<void>(resolve => { setTimeout(resolve, 1) }))
}

/** WebGL tells of a fence only between tasks, so the wait lets the Worker breathe. */
async function wait (c: Ctx, name: number, flags: number, milliseconds: number): Promise<number> {
  const gl = c.gl, sync = c.objects.sync.get(name) as WebGLSync | undefined
  if (sync === undefined) { c.fail(gl.INVALID_VALUE); return gl.WAIT_FAILED }
  gl.flush()
  if (gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED) return gl.ALREADY_SIGNALED
  const from = performance.now(), end = from + Math.min(milliseconds, 10000)
  void flags
  while (performance.now() < end) {
    await turn(from)
    if (gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED) return gl.CONDITION_SATISFIED
    if (gl.isContextLost()) return gl.WAIT_FAILED
  }
  return gl.TIMEOUT_EXPIRED
}
