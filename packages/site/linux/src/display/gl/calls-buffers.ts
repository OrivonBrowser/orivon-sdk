// What OpenGL ES allows and WebGL refuses about buffers, given by copies kept here:
// one buffer used for indices and for vertices is two WebGL buffers of the same bytes; an attribute that is GL_FIXED,
// or not aligned to its type, or further apart than 255 bytes, is read once into a packed buffer of floats or of its
// own type, again only when the source has changed. Nothing here costs a program that does none of this.
import { OP } from './gen/ops.ts'
import type { Ctx, Say } from './group.ts'
import type { Args, Table } from './wire.ts'
import { pointer } from './pointer.ts'

const GL = { ARRAY: 0x8892, ELEMENT: 0x8893, COPY_READ: 0x8f36, COPY_WRITE: 0x8f37, FIXED: 0x140c, FLOAT: 0x1406, VAO: 0x85b5 } as const
const BINDING: Record<number, number> = { 0x8892: 0x8894, 0x8893: 0x8895, 0x8f36: 0x8f36, 0x8f37: 0x8f37, 0x88eb: 0x88ed, 0x88ec: 0x88ef, 0x8a11: 0x8a28, 0x8c8e: 0x8c8f }
const UNIT: Record<number, number> = { 0x1400: 1, 0x1401: 1, 0x1402: 2, 0x1403: 2, 0x140b: 2, 0x8d61: 2 }

interface Info { primary: WebGLBuffer, element: boolean | undefined, twin: WebGLBuffer | undefined, version: number }
interface Odd { source: WebGLBuffer, size: number, type: number, normalized: boolean, stride: number, offset: number, made: WebGLBuffer | undefined, version: number }

const infos = new WeakMap<WebGLBuffer, Info>()
const odd = new WeakMap<WebGLVertexArrayObject, Map<number, Odd>>()
/** WebGL's own vertex array, bound until a context is changed, has no object. */
const own = new WeakMap<WebGL2RenderingContext, WebGLVertexArrayObject>()
function arrays (gl: WebGL2RenderingContext): WebGLVertexArrayObject {
  const bound = gl.getParameter(GL.VAO) as WebGLVertexArrayObject | null
  if (bound !== null) return bound
  let mine = own.get(gl)
  if (mine === undefined) { mine = {}; own.set(gl, mine) }
  return mine
}
/** Contexts that have needed either: the rest pay nothing. */
const watched = new WeakSet<WebGL2RenderingContext>()

function info (buffer: WebGLBuffer): Info {
  let i = infos.get(buffer)
  if (i === undefined) { i = { primary: buffer, element: undefined, twin: undefined, version: 0 }; infos.set(buffer, i) }
  return i
}

/** The contents of a buffer, read through a binding that either kind may take. */
function contents (gl: WebGL2RenderingContext, buffer: WebGLBuffer): { bytes: Uint8Array, usage: number } {
  const was = gl.getParameter(GL.COPY_READ) as WebGLBuffer | null
  gl.bindBuffer(GL.COPY_READ, buffer)
  const bytes = new Uint8Array(gl.getBufferParameter(GL.COPY_READ, gl.BUFFER_SIZE) as number)
  const usage = gl.getBufferParameter(GL.COPY_READ, gl.BUFFER_USAGE) as number
  if (bytes.length > 0) gl.getBufferSubData(GL.COPY_READ, 0, bytes)
  gl.bindBuffer(GL.COPY_READ, was)
  return { bytes, usage }
}

function into (gl: WebGL2RenderingContext, buffer: WebGLBuffer, write: () => void): void {
  const was = gl.getParameter(GL.COPY_WRITE) as WebGLBuffer | null
  gl.bindBuffer(GL.COPY_WRITE, buffer)
  write()
  gl.bindBuffer(GL.COPY_WRITE, was)
}

/** The WebGL buffer of a name that may be bound to `target`. */
function forTarget (c: Ctx, target: number, name: number, say: Say): WebGLBuffer | null {
  const primary = c.buffer(name)
  if (primary === null) return primary
  // WebGL takes either kind at a copy binding, but a buffer first bound there is for vertices from then on.
  if (target === GL.COPY_READ || target === GL.COPY_WRITE) { info(primary).element ??= false; return primary }
  const element = target === GL.ELEMENT, i = info(primary)
  if (i.element === undefined) i.element = element
  if (i.element === element) return primary
  if (i.twin === undefined) {
    say('glBindBuffer*: one buffer for indices and for vertices or uniforms, which WebGL refuses: it is kept twice')
    const gl = c.gl, twin = gl.createBuffer(), kind = element ? GL.ELEMENT : GL.ARRAY
    // Its first binding says which kind it is for good.
    const was = gl.getParameter(BINDING[kind] as number) as WebGLBuffer | null
    gl.bindBuffer(kind, twin)
    gl.bindBuffer(kind, was)
    const { bytes, usage } = contents(gl, primary)
    into(gl, twin, () => { gl.bufferData(GL.COPY_WRITE, bytes, usage) })
    i.twin = twin
    infos.set(twin, i)
    c.group.names.set(twin, name)
    watched.add(gl)
  }
  return i.twin
}

/** The other of the two WebGL buffers of one name, where it has two. */
export function otherCopy (buffer: WebGLBuffer): WebGLBuffer | undefined {
  const i = infos.get(buffer)
  return i === undefined || buffer === i.twin ? i?.primary : i.twin
}

/** After a write through `target`: the other copy gets it too, and what was made from the buffer is stale. */
function written (c: Ctx, target: number, mirror: () => void): void {
  const gl = c.gl
  if (!watched.has(gl)) return
  const bound = gl.getParameter(BINDING[target] ?? GL.COPY_WRITE) as WebGLBuffer | null
  const i = bound === null ? undefined : infos.get(bound)
  if (bound === null || i === undefined) return
  i.version++
  const other = bound === i.twin ? i.primary : i.twin
  if (other !== undefined) into(gl, other, mirror)
}

/** A name is deleted: its second buffer goes with it. */
export function dropTwin (gl: WebGL2RenderingContext, buffer: WebGLBuffer): WebGLBuffer | undefined {
  const twin = infos.get(buffer)?.twin
  if (twin !== undefined) gl.deleteBuffer(twin)
  return twin
}

function repack (gl: WebGL2RenderingContext): void {
  const attributes = odd.get(arrays(gl))
  if (attributes === undefined || attributes.size === 0) return
  for (const [index, o] of attributes) {
    const version = info(o.source).version
    if (o.made !== undefined && o.version === version) continue
    const fixed = o.type === GL.FIXED, unit = fixed ? 4 : UNIT[o.type] ?? 4
    const packed = o.type === 0x8d9f || o.type === 0x8368, element = packed ? 4 : o.size * unit
    const { bytes } = contents(gl, o.source), step = o.stride === 0 ? element : o.stride
    const count = Math.max(0, Math.floor((bytes.length - o.offset - element) / step) + 1)
    let data: Uint8Array | Float32Array
    if (fixed) {
      const view = new DataView(bytes.buffer), floats = new Float32Array(count * o.size)
      for (let v = 0; v < count; v++) for (let k = 0; k < o.size; k++) floats[v * o.size + k] = view.getInt32(o.offset + v * step + k * 4, true) / 65536
      data = floats
    } else {
      const close = new Uint8Array(count * element)
      for (let v = 0; v < count; v++) close.set(bytes.subarray(o.offset + v * step, o.offset + v * step + element), v * element)
      data = close
    }
    const was = gl.getParameter(gl.ARRAY_BUFFER_BINDING) as WebGLBuffer | null
    o.made ??= gl.createBuffer()
    gl.bindBuffer(GL.ARRAY, o.made)
    gl.bufferData(GL.ARRAY, data, gl.STATIC_DRAW)
    pointer(gl, index, o.size, fixed ? GL.FLOAT : o.type, o.normalized, 0, 0)
    gl.bindBuffer(GL.ARRAY, was)
    o.version = version
  }
}

export function bufferCalls (t: Table, say: Say): void {
  const set = (op: number, n: number, run: (c: Ctx, a: Args) => void): void => { t[op] = { words: n, run } }
  const after = (op: number, then: (c: Ctx, a: Args) => void): void => {
    const entry = t[op]
    if (entry !== undefined) set(op, entry.words, (c, a) => { void entry.run(c, a); then(c, a) })
  }
  // WebGL restarts primitives at the fixed index always, and has no switch for it: the switch is only remembered.
  const width = t[OP.glLineWidth]
  if (width !== undefined) set(OP.glLineWidth, width.words, (c, a) => {
    if (a.f(0) > 1) say('glLineWidth over 1: WebGL draws every line one pixel wide')
    void width.run(c, a)
  })
  for (const op of [OP.glEnable, OP.glDisable]) {
    const entry = t[op]
    if (entry !== undefined) set(op, entry.words, (c, a) => {
      if (a.u(0) !== 0x8d69) void entry.run(c, a)
      else if (op === OP.glDisable) say('glDisable(GL_PRIMITIVE_RESTART_FIXED_INDEX) has no effect: WebGL always restarts at the fixed index')
    })
  }
  set(OP.glBindBuffer, 2, (c, a) => { c.gl.bindBuffer(a.u(0), forTarget(c, a.u(0), a.u(1), say)) })
  set(OP.glBindBufferBase, 3, (c, a) => { c.gl.bindBufferBase(a.u(0), a.u(1), forTarget(c, a.u(0), a.u(2), say)) })
  set(OP.glBindBufferRange, 5, (c, a) => { c.gl.bindBufferRange(a.u(0), a.u(1), forTarget(c, a.u(0), a.u(2), say), a.i(3), a.i(4)) })

  after(OP.glBufferData, (c, a) => {
    const target = a.u(0)
    written(c, target, () => {
      if (a.u(2) === 0xffffffff) c.gl.bufferData(GL.COPY_WRITE, a.u(3), a.u(1))
      else c.gl.bufferData(GL.COPY_WRITE, a.bytes(2), a.u(1))
    })
  })
  after(OP.glBufferSubData, (c, a) => { written(c, a.u(0), () => { c.gl.bufferSubData(GL.COPY_WRITE, a.u(1), a.bytes(2)) }) })

  const copy = t[OP.glCopyBufferSubData]
  set(OP.glCopyBufferSubData, 5, (c, a) => {
    const gl = c.gl, read = a.u(0), write = a.u(1), from = a.i(2), to = a.i(3), size = a.i(4)
    const source = gl.getParameter(BINDING[read] ?? GL.COPY_READ) as WebGLBuffer | null
    const dest = gl.getParameter(BINDING[write] ?? GL.COPY_WRITE) as WebGLBuffer | null
    // The two copies of one name share what is known of it, and are of the two kinds.
    const isElement = (b: WebGLBuffer): boolean => { const i = info(b); return (b === i.twin) !== (i.element === true) }
    if (source === null || dest === null || isElement(source) === isElement(dest)) void copy?.run(c, a)
    else {
      // WebGL copies only between buffers of one kind: the bytes go by way of this Worker.
      say('glCopyBufferSubData: between an index buffer and another, which WebGL refuses: the bytes go by way of the display')
      const { bytes } = contents(gl, source)
      if (from < 0 || to < 0 || size < 0 || from + size > bytes.length) { c.fail(gl.INVALID_VALUE); return }
      into(gl, dest, () => { gl.bufferSubData(GL.COPY_WRITE, to, bytes.subarray(from, from + size)) })
    }
    if (dest !== null) {
      const i = info(dest), other = dest === i.twin ? i.primary : i.twin
      i.version++
      // The part copied alone: one of the two may have been made longer than the other.
      if (other !== undefined && to >= 0 && size > 0) {
        const { bytes } = contents(gl, dest)
        into(gl, other, () => { gl.bufferSubData(GL.COPY_WRITE, to, bytes.subarray(to, to + size)) })
      }
    }
  })

  const pointer = t[OP.glVertexAttribPointer]
  set(OP.glVertexAttribPointer, 6, (c, a) => {
    const gl = c.gl, index = a.u(0), size = a.i(1), type = a.u(2), stride = a.i(4), offset = a.u(5)
    const unit = type === GL.FIXED ? 4 : UNIT[type] ?? 4
    // What OpenGL ES refuses too goes to WebGL, which says so: nothing is kept for it.
    const valid = index < 16 && size >= 1 && size <= 4 && stride >= 0
    const refused = valid && (type === GL.FIXED || stride % unit !== 0 || offset % unit !== 0 || stride > 255)
    const source = refused ? gl.getParameter(gl.ARRAY_BUFFER_BINDING) as WebGLBuffer | null : null
    let vao = watched.has(gl) || refused ? odd.get(arrays(gl)) : undefined
    vao?.delete(index)
    if (source === null) { void pointer?.run(c, a); return }
    if (vao === undefined) { vao = new Map(); odd.set(arrays(gl), vao) }
    info(source)
    watched.add(gl)
    say('glVertexAttribPointer: GL_FIXED, an unaligned offset or stride, or a stride over 255, which WebGL refuses: read from a packed copy')
    vao.set(index, { source, size, type, normalized: a.u(3) !== 0, stride, offset, made: undefined, version: -1 })
  })

  for (const op of [OP.glDrawArrays, OP.glDrawArraysInstanced, OP.glDrawElements, OP.glDrawElementsInstanced]) {
    const entry = t[op]
    if (entry !== undefined) set(op, entry.words, (c, a) => { if (watched.has(c.gl)) repack(c.gl); void entry.run(c, a) })
  }
}
