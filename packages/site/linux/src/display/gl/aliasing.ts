// OpenGL ES lets two attributes of a program be bound to one location; WebGL refuses to link that. Such a program is
// linked with the second name at a location of this library's own, is told the location it asked for, and before each
// draw what is at that location is put on the other one too. Only programs that alias pay for any of this.
import { OP } from './gen/ops.ts'
import type { Ctx, Say } from './group.ts'
import type { Table } from './wire.ts'
import { integerPointer, pointer } from './pointer.ts'

/** The first location a second name may take: matrices take up to four each, from here down. */
const HIGH = 12

interface Alias { asked: number, real: number, slots: number }
const bound = new WeakMap<WebGLProgram, Map<string, number>>()
const aliases = new WeakMap<WebGLProgram, Map<string, Alias>>()
const COLUMNS: Record<number, number> = { 0x8b5a: 2, 0x8b5b: 3, 0x8b5c: 4, 0x8b65: 2, 0x8b66: 2, 0x8b67: 3, 0x8b68: 3, 0x8b69: 4, 0x8b6a: 4 }

/** The location the program was told of, where it is not the one WebGL has. */
export function askedLocation (program: WebGLProgram, name: string): number | undefined {
  return aliases.get(program)?.get(name)?.asked
}

function link (gl: WebGL2RenderingContext, program: WebGLProgram, say: Say): void {
  const names = bound.get(program)
  aliases.delete(program)
  if (names === undefined) return
  const first = new Set<number>(), second: string[] = []
  for (const [name, at] of names) { if (first.has(at)) second.push(name); else first.add(at) }
  if (second.length === 0 || gl.getProgramParameter(program, gl.LINK_STATUS) === true) return
  say('glBindAttribLocation: two attributes at one location, which WebGL refuses: one is moved and fed with the same')
  const mine = new Map<string, Alias>()
  let real = HIGH
  for (const name of second) {
    if (real < 0) return
    mine.set(name, { asked: names.get(name) as number, real, slots: 1 })
    gl.bindAttribLocation(program, real, name)
    real -= 4
  }
  gl.linkProgram(program)
  if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) return
  for (let i = 0; i < (gl.getProgramParameter(program, gl.ACTIVE_ATTRIBUTES) as number); i++) {
    const info = gl.getActiveAttrib(program, i), alias = info === null ? undefined : mine.get(info.name)
    if (info !== null && alias !== undefined) alias.slots = COLUMNS[info.type] ?? 1
  }
  aliases.set(program, mine)
}

function copy (gl: WebGL2RenderingContext, from: number, to: number): void {
  const get = (name: number): unknown => gl.getVertexAttrib(from, name)
  const value = get(gl.CURRENT_VERTEX_ATTRIB)
  if (value instanceof Int32Array) gl.vertexAttribI4iv(to, value)
  else if (value instanceof Uint32Array) gl.vertexAttribI4uiv(to, value)
  else gl.vertexAttrib4fv(to, value as Float32Array)
  gl.vertexAttribDivisor(to, get(gl.VERTEX_ATTRIB_ARRAY_DIVISOR) as number)
  const buffer = get(gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING) as WebGLBuffer | null
  if (get(gl.VERTEX_ATTRIB_ARRAY_ENABLED) !== true || buffer === null) { gl.disableVertexAttribArray(to); return }
  const was = gl.getParameter(gl.ARRAY_BUFFER_BINDING) as WebGLBuffer | null
  const size = get(gl.VERTEX_ATTRIB_ARRAY_SIZE) as number, type = get(gl.VERTEX_ATTRIB_ARRAY_TYPE) as number
  const stride = get(gl.VERTEX_ATTRIB_ARRAY_STRIDE) as number, offset = gl.getVertexAttribOffset(from, gl.VERTEX_ATTRIB_ARRAY_POINTER)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  if (get(gl.VERTEX_ATTRIB_ARRAY_INTEGER) === true) integerPointer(gl, to, size, type, stride, offset)
  else pointer(gl, to, size, type, get(gl.VERTEX_ATTRIB_ARRAY_NORMALIZED) === true, stride, offset)
  gl.bindBuffer(gl.ARRAY_BUFFER, was)
  gl.enableVertexAttribArray(to)
}

export function aliasingCalls (t: Table, say: Say): void {
  const wrap = (op: number, run: (c: Ctx, a: { u: (i: number) => number, text: (i: number) => string }, call: () => void | Promise<void>) => void | Promise<void>): void => {
    const entry = t[op]
    if (entry !== undefined) t[op] = { words: entry.words, run: (c, a) => run(c, a, () => entry.run(c, a)) }
  }
  wrap(OP.glBindAttribLocation, (c, a, call) => {
    void call()
    const program = c.group.objects.program.get(a.u(0)) as WebGLProgram | undefined
    if (program === undefined) return
    let names = bound.get(program)
    if (names === undefined) { names = new Map(); bound.set(program, names) }
    if (names.size < 64) names.set(a.text(2), a.u(1))
  })
  wrap(OP.glLinkProgram, (c, a, call) => {
    const program = c.group.objects.program.get(a.u(0)) as WebGLProgram | undefined
    // Where a name was moved before, it goes back first: this link may not need it moved.
    if (program !== undefined) for (const [name, alias] of aliases.get(program) ?? []) c.gl.bindAttribLocation(program, alias.asked, name)
    void call()
    if (program !== undefined) link(c.gl, program, say)
  })
  for (const op of [OP.glDrawArrays, OP.glDrawArraysInstanced, OP.glDrawElements, OP.glDrawElementsInstanced])
    wrap(op, (c, _, call) => {
      const program = c.gl.getParameter(c.gl.CURRENT_PROGRAM) as WebGLProgram | null
      for (const alias of program === null ? [] : aliases.get(program)?.values() ?? [])
        for (let k = 0; k < alias.slots; k++) copy(c.gl, alias.asked + k, alias.real + k)
      return call()
    })
}
