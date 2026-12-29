// A draw with a uniform block that no buffer backs, or a smaller one, gives undefined values in OpenGL ES, and a program
// that never reads them draws as ever; WebGL refuses the whole draw. A buffer of zeros stands behind a block with none
// until the program binds its own. One that is too small is made longer once, what it holds kept: a graphics card may
// count a block in whole vec4s, so that the 584 bytes of a C structure are 592 there and enough on another card.
import { OP } from './gen/ops.ts'
import type { Ctx, Group, Say } from './group.ts'
import { otherCopy } from './calls-buffers.ts'
import { charge } from './memory.ts'
import type { Args, Table } from './wire.ts'
import { NULL_DATA } from './layout.ts'

const UNIFORM = 0x8a11, BINDING = 0x8a28, START = 0x8a29, SIZE = 0x8a2a
/** What is asked for the buffer at each target. */
export const BOUND: Record<number, number> = { 0x8892: 0x8894, 0x8893: 0x8895, 0x8f36: 0x8f36, 0x8f37: 0x8f37, 0x88eb: 0x88ed, 0x88ec: 0x88ef, [UNIFORM]: BINDING, 0x8c8e: 0x8c8f }

/** What each block of a linked program needs: its binding point and its bytes. */
const needs = new WeakMap<WebGLProgram, Array<{ binding: number, bytes: number }>>()
/** The bytes of each buffer as WebGL has it. */
const sizes = new WeakMap<object, number>()
/** The bytes a buffer was made longer to. */
const longer = new WeakMap<object, number>()
interface Range { buffer: WebGLBuffer, start: number, bytes: number }
/** What is at each binding point, `bytes` 0 for a whole buffer: asking WebGL waits for the card's process, at every draw. */
const ranges = new WeakMap<WebGL2RenderingContext, Map<number, Range>>()
const filler = new WeakMap<Group, WebGLBuffer>()
/** Where zeros stand for a buffer of the program's, which may yet be filled far enough to be read. */
const stood = new WeakMap<WebGL2RenderingContext, Map<number, Range>>()
/** The multiple a range must start at, as this card has it. */
const aligns = new WeakMap<WebGL2RenderingContext, number>()

/** The bytes that filling `buffer` anew must leave it: those a block asked for before. */
export const roomFor = (buffer: object | null): number => buffer === null ? 0 : longer.get(buffer) ?? 0

function blocks (gl: WebGL2RenderingContext, program: WebGLProgram): Array<{ binding: number, bytes: number }> {
  let found = needs.get(program)
  if (found === undefined) {
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORM_BLOCKS) as number
    found = Array.from({ length: count }, (_, i) => ({
      binding: gl.getActiveUniformBlockParameter(program, i, gl.UNIFORM_BLOCK_BINDING) as number,
      bytes: gl.getActiveUniformBlockParameter(program, i, gl.UNIFORM_BLOCK_DATA_SIZE) as number,
    }))
    needs.set(program, found)
  }
  return found
}

function zeros (c: Ctx, bytes: number): WebGLBuffer {
  const gl = c.gl
  let mine = filler.get(c.group)
  if (mine === undefined) { mine = gl.createBuffer(); filler.set(c.group, mine) }
  if ((sizes.get(mine) ?? 0) < bytes) {
    const was = gl.getParameter(BINDING) as WebGLBuffer | null
    gl.bindBuffer(UNIFORM, mine)
    gl.bufferData(UNIFORM, bytes, gl.STATIC_DRAW)
    gl.bindBuffer(UNIFORM, was)
    sizes.set(mine, bytes)
  }
  return mine
}

function sizeOf (gl: WebGL2RenderingContext, buffer: WebGLBuffer): number {
  let bytes = sizes.get(buffer)
  if (bytes === undefined) {
    const was = gl.getParameter(gl.COPY_READ_BUFFER) as WebGLBuffer | null
    gl.bindBuffer(gl.COPY_READ_BUFFER, buffer)
    bytes = gl.getBufferParameter(gl.COPY_READ_BUFFER, gl.BUFFER_SIZE) as number
    gl.bindBuffer(gl.COPY_READ_BUFFER, was)
    sizes.set(buffer, bytes)
  }
  return bytes
}

/** Makes `buffer` at least `bytes` long: what it holds is kept, and zeros follow. False past the bound of the card's memory. */
function lengthen (c: Ctx, buffer: WebGLBuffer, bytes: number): boolean {
  const gl = c.gl, READ = gl.COPY_READ_BUFFER, WRITE = gl.COPY_WRITE_BUFFER
  if (!charge(c.group, buffer, 'data', bytes)) return false
  const read = gl.getParameter(READ) as WebGLBuffer | null, write = gl.getParameter(WRITE) as WebGLBuffer | null
  const kept = sizeOf(gl, buffer), aside = gl.createBuffer()
  gl.bindBuffer(READ, buffer); gl.bindBuffer(WRITE, aside)
  gl.bufferData(WRITE, kept, gl.STREAM_COPY)
  gl.copyBufferSubData(READ, WRITE, 0, 0, kept)
  gl.bufferData(READ, bytes, gl.DYNAMIC_DRAW)
  gl.copyBufferSubData(WRITE, READ, 0, 0, kept)
  gl.bindBuffer(READ, read); gl.bindBuffer(WRITE, write)
  gl.deleteBuffer(aside)
  sizes.set(buffer, bytes); longer.set(buffer, bytes)
  return true
}

function byPoint (held: WeakMap<WebGL2RenderingContext, Map<number, Range>>, gl: WebGL2RenderingContext): Map<number, Range> {
  let mine = held.get(gl)
  if (mine === undefined) { mine = new Map(); held.set(gl, mine) }
  return mine
}

function alignOf (gl: WebGL2RenderingContext): number {
  let align = aligns.get(gl)
  if (align === undefined) aligns.set(gl, align = gl.getParameter(gl.UNIFORM_BUFFER_OFFSET_ALIGNMENT) as number)
  return align
}

/** The program has put a buffer at a binding point. */
function note (gl: WebGL2RenderingContext, binding: number, start: number, bytes: number): void {
  const buffer = gl.getIndexedParameter(BINDING, binding) as WebGLBuffer | null
  if (buffer !== null) byPoint(ranges, gl).set(binding, { buffer, start, bytes })
}

/** The part of `buffer` that is at a binding point. */
function rangeOf (gl: WebGL2RenderingContext, binding: number, buffer: WebGLBuffer): Range {
  let range = byPoint(ranges, gl).get(binding)
  if (range?.buffer !== buffer) {
    range = { buffer, start: gl.getIndexedParameter(START, binding) as number, bytes: gl.getIndexedParameter(SIZE, binding) as number }
    byPoint(ranges, gl).set(binding, range)
  }
  return range
}

/** Puts `buffer` at a binding point, and what a program bound by itself back where it was. */
function put (gl: WebGL2RenderingContext, binding: number, range: Range): void {
  const generic = gl.getParameter(BINDING) as WebGLBuffer | null
  if (range.bytes === 0) gl.bindBufferBase(UNIFORM, binding, range.buffer)
  else gl.bindBufferRange(UNIFORM, binding, range.buffer, range.start, range.bytes)
  gl.bindBuffer(UNIFORM, generic)
  byPoint(ranges, gl).set(binding, range)
}

/** The program's buffer again, where zeros stood for it and it now reaches the start of its range. */
function returned (gl: WebGL2RenderingContext, binding: number): WebGLBuffer | undefined {
  const theirs = stood.get(gl)?.get(binding)
  if (theirs === undefined || theirs.start >= sizeOf(gl, theirs.buffer) || !gl.isBuffer(theirs.buffer)) return undefined
  stood.get(gl)?.delete(binding)
  put(gl, binding, theirs)
  return theirs.buffer
}

function back (c: Ctx, say: Say): void {
  const gl = c.gl, program = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram | null
  if (program === null) return
  for (const { binding, bytes } of blocks(gl, program)) {
    let buffer = gl.getIndexedParameter(BINDING, binding) as WebGLBuffer | null
    if (buffer !== null && buffer === filler.get(c.group)) buffer = returned(gl, binding) ?? buffer
    if (buffer === null) say('glDraw*: a uniform block has no buffer behind it, which WebGL refuses: zeros stand there')
    // The zeros are one buffer for all, made longer where this block asks more of it.
    if (buffer === null || buffer === filler.get(c.group)) {
      const made = zeros(c, bytes)
      if (buffer === null) put(gl, binding, { buffer: made, start: 0, bytes: 0 })
      continue
    }
    const range = rangeOf(gl, binding, buffer), end = range.start + bytes, size = sizeOf(gl, buffer)
    // A range that starts past the end holds nothing of the program's, yet.
    if (size < end && (range.start > size || !lengthen(c, buffer, end))) {
      say(range.start > size ? 'glDraw*: a uniform block range starts past the end of its buffer: it reads zeros'
        : 'glDraw*: a buffer cannot be made longer past the bound of the card\'s memory: its uniform block reads zeros')
      byPoint(stood, gl).set(binding, range)
      put(gl, binding, { buffer: zeros(c, bytes), start: 0, bytes: 0 })
      continue
    }
    if (size < end) say('glDraw*: a uniform block is longer than the buffer behind it, which WebGL refuses: the buffer is made longer, with zeros behind what it holds')
    if (range.bytes !== 0 && range.bytes < bytes) {
      say('glBindBufferRange: a range shorter than its uniform block, which WebGL refuses: the range is made as long as the block')
      put(gl, binding, { ...range, bytes })
    }
  }
}

/** The bytes the program gave a binding point, not those it was made longer to. */
export const rangeAsked = (c: Ctx, binding: number): number => c.state.get(OP.glBindBufferBase * 0x400000 + ((UNIFORM << 8) | binding))?.words[4] ?? 0

export function blockCalls (t: Table, say: Say): void {
  const wrap = (op: number, run: (c: Ctx, a: Args, call: () => void | Promise<void>) => void | Promise<void>): void => {
    const entry = t[op]
    if (entry !== undefined) t[op] = { words: entry.words, run: (c, a) => run(c, a, () => entry.run(c, a)) }
  }
  wrap(OP.glBufferData, (c, a, call) => {
    const bytes = a.u(2) === NULL_DATA ? a.u(3) : a.u(2), bound = BOUND[a.u(0)]
    const buffer = bound === undefined ? null : c.gl.getParameter(bound) as WebGLBuffer | null
    if (buffer === null) return call()
    if (roomFor(buffer) > bytes && !charge(c.group, buffer, 'data', roomFor(buffer))) longer.delete(buffer)
    sizes.set(buffer, Math.max(bytes, roomFor(buffer)))
    const other = otherCopy(buffer)
    if (other !== undefined) sizes.delete(other)
    return call()
  })
  wrap(OP.glBindBufferBase, (c, a, call) => {
    const done = call()
    if (a.u(0) === UNIFORM) { stood.get(c.gl)?.delete(a.u(1)); note(c.gl, a.u(1), 0, 0) }
    return done
  })
  wrap(OP.glBindBufferRange, (c, a, call) => {
    const done = call(), start = a.i(3), bytes = a.i(4)
    if (a.u(0) !== UNIFORM) return done
    stood.get(c.gl)?.delete(a.u(1))
    // A range that a card may refuse is asked for at the draw.
    if (start >= 0 && start % alignOf(c.gl) === 0 && bytes > 0) note(c.gl, a.u(1), start, bytes)
    else byPoint(ranges, c.gl).delete(a.u(1))
    return done
  })
  for (const op of [OP.glLinkProgram, OP.glUniformBlockBinding])
    wrap(op, (c, a, call) => {
      const program = c.group.objects.program.get(a.u(0)) as WebGLProgram | undefined
      if (program !== undefined) needs.delete(program)
      return call()
    })
  for (const op of [OP.glDrawArrays, OP.glDrawArraysInstanced, OP.glDrawElements, OP.glDrawElementsInstanced])
    wrap(op, (c, _, call) => { back(c, say); return call() })
}
