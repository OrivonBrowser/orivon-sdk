// What OpenGL ES allows, WebGL refuses for good and no copy here can give: said once, by the name a developer knows.
// WebGL itself leaves the GL error.
import { OP } from './gen/ops.ts'
import type { Ctx } from './group.ts'
import { drawByFace } from './stencil-faces.ts'
import type { Table } from './wire.ts'

const FRONT = 0x0404, BACK = 0x0405, STENCIL_TEST = 0x0b90
const colour = (f: number): boolean => f === 0x8001 || f === 0x8002
const alpha = (f: number): boolean => f === 0x8003 || f === 0x8004

function facesDiffer (c: Ctx): boolean {
  if (c.state.get(OP.glEnable * 0x400000 + STENCIL_TEST)?.op !== OP.glEnable) return false
  const differ = (op: number, words: number[]): boolean => {
    const front = c.state.get(op * 0x400000 + FRONT)?.words, back = c.state.get(op * 0x400000 + BACK)?.words
    const standard = words.map(i => op === OP.glStencilMaskSeparate || i === 3 ? 0xffffffff : 0)
    return words.some((i, k) => (front?.[i] ?? standard[k]) !== (back?.[i] ?? standard[k]))
  }
  return differ(OP.glStencilFuncSeparate, [2, 3]) || differ(OP.glStencilMaskSeparate, [1])
}

export function refusedCalls (t: Table, say: (what: string) => void): Table {
  const before = (op: number, check: (c: Ctx, word: (i: number) => number) => void): void => {
    const entry = t[op]
    if (entry !== undefined) t[op] = { words: entry.words, run: (c, a) => { check(c, i => a.u(i)); return entry.run(c, a) } }
  }
  const blend = (pairs: Array<[number, number]>) => (_: Ctx, word: (i: number) => number): void => {
    if (pairs.some(([s, d]) => (colour(word(s)) && alpha(word(d))) || (alpha(word(s)) && colour(word(d)))))
      say('a blend of constant colour with constant alpha is not supported: WebGL refuses it')
  }
  before(OP.glBlendFunc, blend([[0, 1]]))
  before(OP.glBlendFuncSeparate, blend([[0, 1]]))
  for (const op of [OP.glDrawArrays, OP.glDrawArraysInstanced, OP.glDrawElements, OP.glDrawElementsInstanced]) {
    const entry = t[op]
    if (entry === undefined) continue
    t[op] = {
      words: entry.words,
      run: (c, a) => {
        if (!facesDiffer(c)) return entry.run(c, a)
        if (drawByFace(c.gl, a.u(0), () => { void entry.run(c, a) })) return
        say('front and back stencil references or masks that differ are not supported while vertices are captured: WebGL refuses the draw')
        return entry.run(c, a)
      }
    }
  }
  // ETC2 is part of OpenGL ES 3.0; most desktop cards give WebGL none. The format is the third word of the whole-image calls.
  for (const op of [OP.glCompressedTexImage2D, OP.glCompressedTexImage3D]) {
    before(op, (c, word) => {
      if (word(2) >= 0x9270 && word(2) <= 0x9279 && c.gl.getExtension('WEBGL_compressed_texture_etc') === null)
        say('glCompressedTexImage: ETC2 and EAC textures are not supported on this graphics card: WebGL offers none')
    })
  }
  return t
}
