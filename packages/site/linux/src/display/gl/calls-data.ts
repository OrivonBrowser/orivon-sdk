// Buffers, attributes, draws and uniform arrays.
import { OP } from './gen/ops.ts'
import type { Ctx } from './group.ts'
import { BadRecord, type Args, type Table } from './wire.ts'
import { NULL_DATA } from './layout.ts'
import { BOUND, roomFor } from './blocks.ts'
import { integerPointer, pointer } from './pointer.ts'

/** Bytes as 32-bit values, copied only where they do not lie on a multiple of 4. */
function words<T extends Float32Array | Int32Array | Uint32Array> (make: new (b: ArrayBufferLike, o: number, n: number) => T, bytes: Uint8Array): T {
  const at = bytes.byteOffset % 4 === 0 ? bytes : bytes.slice()
  return new make(at.buffer, at.byteOffset, at.length >>> 2)
}

export function dataCalls (t: Table): void {
  const set = (op: number, n: number, run: (c: Ctx, a: Args) => void): void => { t[op] = { words: n, run } }

  set(OP.glBufferData, 4, (c, a) => {
    const target = a.u(0), usage = a.u(1), none = a.u(2) === NULL_DATA, bytes = none ? a.u(3) : a.u(2)
    const binding = BOUND[target], room = binding === undefined ? 0 : roomFor(c.gl.getParameter(binding) as object | null)
    if (room > bytes) { c.gl.bufferData(target, room, usage); if (!none) c.gl.bufferSubData(target, 0, a.bytes(2)) } else if (none) c.gl.bufferData(target, bytes, usage)
    else c.gl.bufferData(target, a.bytes(2), usage)
  })
  set(OP.glBufferSubData, 4, (c, a) => { c.gl.bufferSubData(a.u(0), a.u(1), a.bytes(2)) })
  set(OP.glCopyBufferSubData, 5, (c, a) => { c.gl.copyBufferSubData(a.u(0), a.u(1), a.i(2), a.i(3), a.i(4)) })
  // What MapBufferRange reads back, written into the program's memory while it waits.
  set(OP.glMapBufferRange, 4, (c, a) => { c.gl.getBufferSubData(a.u(0), a.u(1), a.far(a.u(3), a.u(2))) })

  set(OP.glVertexAttribPointer, 6, (c, a) => { pointer(c.gl, a.u(0), a.i(1), a.u(2), a.u(3) !== 0, a.i(4), a.u(5)) })
  set(OP.glVertexAttribIPointer, 5, (c, a) => { integerPointer(c.gl, a.u(0), a.i(1), a.u(2), a.i(3), a.u(4)) })
  set(OP.glDrawArrays, 3, (c, a) => { c.gl.drawArrays(a.u(0), a.i(1), a.i(2)) })
  set(OP.glDrawArraysInstanced, 4, (c, a) => { c.gl.drawArraysInstanced(a.u(0), a.i(1), a.i(2), a.i(3)) })
  set(OP.glDrawElements, 4, (c, a) => { c.gl.drawElements(a.u(0), a.i(1), a.u(2), a.u(3)) })
  set(OP.glDrawElementsInstanced, 5, (c, a) => { c.gl.drawElementsInstanced(a.u(0), a.i(1), a.u(2), a.u(3), a.i(4)) })

  const attrib = (op: number, run: (gl: WebGL2RenderingContext, index: number, a: Args) => void, n: number): void => { set(op, 1 + n, (c, a) => { run(c.gl, a.u(0), a) }) }
  const floats = (a: Args, n: number): number[] => Array.from({ length: n }, (_, i) => a.f(1 + i))
  attrib(OP.glVertexAttrib1fv, (gl, i, a) => { gl.vertexAttrib1fv(i, floats(a, 1)) }, 1)
  attrib(OP.glVertexAttrib2fv, (gl, i, a) => { gl.vertexAttrib2fv(i, floats(a, 2)) }, 2)
  attrib(OP.glVertexAttrib3fv, (gl, i, a) => { gl.vertexAttrib3fv(i, floats(a, 3)) }, 3)
  attrib(OP.glVertexAttrib4fv, (gl, i, a) => { gl.vertexAttrib4fv(i, floats(a, 4)) }, 4)
  attrib(OP.glVertexAttribI4iv, (gl, i, a) => { gl.vertexAttribI4i(i, a.i(1), a.i(2), a.i(3), a.i(4)) }, 4)
  attrib(OP.glVertexAttribI4uiv, (gl, i, a) => { gl.vertexAttribI4ui(i, a.u(1), a.u(2), a.u(3), a.u(4)) }, 4)

  // Uniform arrays: location, transpose, then the values.
  const uniform = (op: number, run: (c: Ctx, l: WebGLUniformLocation | null, transpose: boolean, bytes: Uint8Array) => void): void => {
    set(op, 4, (c, a) => { run(c, c.location(a.i(0)), a.u(1) !== 0, a.bytes(2)) })
  }
  for (const n of [1, 2, 3, 4] as const) {
    uniform(OP[`glUniform${n}fv`], (c, l, _, b) => { c.gl[`uniform${n}fv`](l, words(Float32Array, b)) })
    uniform(OP[`glUniform${n}iv`], (c, l, _, b) => { c.gl[`uniform${n}iv`](l, words(Int32Array, b)) })
    uniform(OP[`glUniform${n}uiv`], (c, l, _, b) => { c.gl[`uniform${n}uiv`](l, words(Uint32Array, b)) })
  }
  for (const s of ['2', '3', '4', '2x3', '3x2', '2x4', '4x2', '3x4', '4x3'] as const)
    uniform(OP[`glUniformMatrix${s}fv`], (c, l, transpose, b) => { c.gl[`uniformMatrix${s}fv`](l, transpose, words(Float32Array, b)) })

  set(OP.glClearBufferfv, 4, (c, a) => { c.gl.clearBufferfv(a.u(0), a.i(1), words(Float32Array, a.bytes(2))) })
  set(OP.glClearBufferiv, 4, (c, a) => { c.gl.clearBufferiv(a.u(0), a.i(1), words(Int32Array, a.bytes(2))) })
  set(OP.glClearBufferuiv, 4, (c, a) => { c.gl.clearBufferuiv(a.u(0), a.i(1), words(Uint32Array, a.bytes(2))) })

  set(OP.glDrawBuffers, 2, (c, a) => {
    const bytes = a.bytes(0)
    // The library sends no more than the context has, 16 at most: a longer list is not the library's.
    if (bytes.length > 64) throw new BadRecord('more than 16 draw buffers')
    let list: number[] = Array.from(words(Uint32Array, bytes))
    // A surface with a framebuffer of its own answers for the drawing buffer.
    if (c.gl.getParameter(c.gl.DRAW_FRAMEBUFFER_BINDING) === c.draw?.back?.fbo && c.draw?.back !== undefined) list = list.map(b => b === c.gl.BACK ? c.gl.COLOR_ATTACHMENT0 : b)
    c.gl.drawBuffers(list)
  })
  set(OP.glInvalidateFramebuffer, 3, (c, a) => { c.gl.invalidateFramebuffer(a.u(0), words(Uint32Array, a.bytes(1))) })
  set(OP.glInvalidateSubFramebuffer, 7, (c, a) => { c.gl.invalidateSubFramebuffer(a.u(0), words(Uint32Array, a.bytes(5)), a.i(1), a.i(2), a.i(3), a.i(4)) })
}
