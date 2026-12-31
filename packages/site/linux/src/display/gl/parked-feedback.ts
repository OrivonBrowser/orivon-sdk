// OpenGL ES lets a buffer that transform feedback wrote stay at its binding while it is read or drawn from; WebGL
// refuses every such use of it while the feedback object that holds it is bound. So the program's object is bound only
// while feedback runs, and for the calls that set or ask its bindings; at other times WebGL's own, empty one is. The
// program's default object is one of this library's.
import { integerPointer, pointer } from './pointer.ts'
import { OP } from './gen/ops.ts'
import type { Ctx } from './group.ts'
import type { Args, Table } from './wire.ts'

const TARGET = 0x8c8e, FEEDBACK = 0x8e22, GL_VAO = 0x85b5
/** TRANSFORM_FEEDBACK_PAUSED, _ACTIVE, _BINDING, _BUFFER_BINDING, _BUFFER_START and _BUFFER_SIZE. */
const ASKED = new Set([0x8e23, 0x8e24, 0x8e25, 0x8c8f, 0x8c84, 0x8c85])

interface Bound { own: WebGLTransformFeedback | undefined, object: WebGLTransformFeedback | undefined }
const bound = new WeakMap<WebGL2RenderingContext, Bound>()
/** Feedback runs or is paused on these; `moved` puts back the other bindings let go of while it writes. */
const running = new WeakMap<WebGLTransformFeedback, { paused: boolean, moved: Array<() => void> }>()
/** ARRAY, COPY_READ, COPY_WRITE, PIXEL_PACK, PIXEL_UNPACK and UNIFORM, each with what asks for its buffer. */
const OTHERS: ReadonlyArray<[number, number]> = [[0x8892, 0x8894], [0x8f36, 0x8f36], [0x8f37, 0x8f37], [0x88eb, 0x88ed], [0x88ec, 0x88ef], [0x8a11, 0x8a28]]

/** What a parked input points at: pointed at nothing, it still counts as a use of the buffer it had (Chromium). */
const spare = new WeakMap<WebGL2RenderingContext, WebGLBuffer>()
/** An input that is switched off lets go of the buffer it points at, and the answer points it there again. */
function letGo (gl: WebGL2RenderingContext, index: number): () => void {
  const get = (name: number): number => gl.getVertexAttrib(index, name) as number
  const buffer = gl.getVertexAttrib(index, gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING) as WebGLBuffer, vao = gl.getParameter(GL_VAO) as WebGLVertexArrayObject | null
  const size = get(gl.VERTEX_ATTRIB_ARRAY_SIZE), type = get(gl.VERTEX_ATTRIB_ARRAY_TYPE), stride = get(gl.VERTEX_ATTRIB_ARRAY_STRIDE)
  const whole = gl.getVertexAttrib(index, gl.VERTEX_ATTRIB_ARRAY_INTEGER) === true, normal = gl.getVertexAttrib(index, gl.VERTEX_ATTRIB_ARRAY_NORMALIZED) === true
  const offset = gl.getVertexAttribOffset(index, gl.VERTEX_ATTRIB_ARRAY_POINTER)
  let aside = spare.get(gl)
  if (aside === undefined) spare.set(gl, aside = gl.createBuffer())
  const at = (to: WebGLBuffer, from: number): void => {
    const was = gl.getParameter(gl.ARRAY_BUFFER_BINDING) as WebGLBuffer | null
    gl.bindBuffer(gl.ARRAY_BUFFER, to)
    if (whole) integerPointer(gl, index, size, type, stride, from); else pointer(gl, index, size, type, normal, stride, from)
    gl.bindBuffer(gl.ARRAY_BUFFER, was)
  }
  at(aside, 0)
  return () => {
    // Deleted meanwhile, the buffer or the array it was an input of.
    if (!gl.isBuffer(buffer) || (vao !== null && !gl.isVertexArray(vao))) return
    const now = gl.getParameter(GL_VAO) as WebGLVertexArrayObject | null
    gl.bindVertexArray(vao); at(buffer, offset); gl.bindVertexArray(now)
  }
}

/** WebGL writes no buffer that a binding other than feedback's holds, even one nothing reads. */
function apart (gl: WebGL2RenderingContext): Array<() => void> {
  const written = new Set<unknown>()
  for (let i = 0; i < (gl.getParameter(gl.MAX_TRANSFORM_FEEDBACK_SEPARATE_ATTRIBS) as number); i++) written.add(gl.getIndexedParameter(gl.TRANSFORM_FEEDBACK_BUFFER_BINDING, i))
  const moved: Array<() => void> = []
  for (let i = 0; i < (gl.getParameter(gl.MAX_VERTEX_ATTRIBS) as number); i++)
    if (gl.getVertexAttrib(i, gl.VERTEX_ATTRIB_ARRAY_ENABLED) !== true && (written.has(gl.getVertexAttrib(i, gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING) ?? undefined))) moved.push(letGo(gl, i))
  for (const [target, asked] of OTHERS) {
    const buffer = gl.getParameter(asked) as WebGLBuffer | null
    if (buffer !== null && written.has(buffer)) { moved.push(() => { gl.bindBuffer(target, buffer) }); gl.bindBuffer(target, null) }
  }
  return moved
}
const back = (moved: Array<() => void>): void => { for (const put of moved.splice(0)) put() }

function of (gl: WebGL2RenderingContext): Bound {
  let b = bound.get(gl)
  if (b === undefined) bound.set(gl, b = { own: undefined, object: undefined })
  return b
}
function current (gl: WebGL2RenderingContext): WebGLTransformFeedback {
  const b = of(gl)
  // A deleted object leaves the default one bound, as OpenGL ES does.
  if (b.object !== undefined && !gl.isTransformFeedback(b.object)) b.object = undefined
  return b.object ?? (b.own ??= gl.createTransformFeedback() as WebGLTransformFeedback)
}
const live = (object: WebGLTransformFeedback): boolean => running.get(object)?.paused === false
const park = (gl: WebGL2RenderingContext, object: WebGLTransformFeedback): void => {
  if (!live(object)) gl.bindTransformFeedback(FEEDBACK, null)
}

export function parkedFeedbackCalls (t: Table): void {
  const wrap = (op: number, run: (c: Ctx, a: Args, call: () => void | Promise<void>) => void | Promise<void>): void => {
    const entry = t[op]
    if (entry !== undefined) t[op] = { words: entry.words, run: (c, a) => run(c, a, () => entry.run(c, a)) }
  }
  /** `call` with the program's object bound. */
  const inside = (c: Ctx, call: () => void | Promise<void>, then?: (object: WebGLTransformFeedback) => void): void | Promise<void> => {
    const gl = c.gl, object = current(gl)
    // WebGL refuses even a bind of the same object while it writes.
    if (!live(object)) gl.bindTransformFeedback(FEEDBACK, object)
    const done = call()
    const after = (): void => { then?.(object); park(gl, object) }
    if (done instanceof Promise) return done.finally(after)
    after()
  }
  wrap(OP.glBindTransformFeedback, (c, a, call) => {
    const gl = c.gl
    if (a.u(0) !== FEEDBACK) return call()
    if (live(current(gl))) { c.fail(gl.INVALID_OPERATION); return }
    const object = c.transformFeedback(a.u(1)) ?? undefined
    of(gl).object = object
    // Its first binding makes it an object.
    if (object !== undefined) gl.bindTransformFeedback(FEEDBACK, object)
    gl.bindTransformFeedback(FEEDBACK, null)
  })
  wrap(OP.glBeginTransformFeedback, (c, a, call) => inside(c, () => {
    const gl = c.gl, object = current(gl)
    if (running.has(object)) return call()
    const moved = apart(gl)
    const done = call()
    if (gl.getParameter(gl.TRANSFORM_FEEDBACK_ACTIVE) === true) running.set(object, { paused: false, moved })
    else back(moved)
    return done
  }))
  wrap(OP.glEndTransformFeedback, (c, _, call) => inside(c, call, object => {
    const r = running.get(object)
    if (r === undefined) return
    running.delete(object)
    back(r.moved)
  }))
  wrap(OP.glPauseTransformFeedback, (c, _, call) => inside(c, call, object => {
    const r = running.get(object)
    if (r === undefined || r.paused) return
    r.paused = true
    back(r.moved)
  }))
  wrap(OP.glResumeTransformFeedback, (c, _, call) => inside(c, () => {
    const r = running.get(current(c.gl))
    if (r?.paused !== true) return call()
    r.moved = apart(c.gl)
    r.paused = false
    return call()
  }))
  for (const op of [OP.glBindBufferBase, OP.glBindBufferRange])
    wrap(op, (c, a, call) => a.u(0) === TARGET ? inside(c, call) : call())
  wrap(OP.Get, (c, a, call) => ASKED.has(a.u(1)) ? inside(c, call) : call())
}
