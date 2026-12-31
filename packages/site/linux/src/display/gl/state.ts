// The state of the program's contexts. Each call that sets state is kept, by what it sets, as the record it came as;
// making another context of the same group current puts its records, or the defaults, on the one WebGL context.
import { OP } from './gen/ops.ts'
import { LIMITS, STREAMS, type Ctx, type Kind } from './group.ts'
import { madeArgs, type Args, type Table } from './wire.ts'

interface Setting { op: number, words: Uint32Array, rank: number, standard: Uint32Array | undefined }
export type Saved = Map<number, Setting>

const F32 = new Float32Array(1), U32 = new Uint32Array(F32.buffer)
const bits = (f: number): number => { F32[0] = f; return U32[0] as number }
const gl = { ONE: 1, ZERO: 0, FUNC_ADD: 0x8006, BACK: 0x0405, LESS: 0x0201, CCW: 0x0901, ALWAYS: 0x0207, KEEP: 0x1e00, TEXTURE0: 0x84c0, DONT_CARE: 0x1100, DITHER: 0x0bd0, FRONT: 0x0404, FRONT_AND_BACK: 0x0408 }
const ALL = 0xffffffff

// Lower ranks are applied first: indexed buffer bindings before the generic one they also set, the active unit last.
const RANK = { early: 0, indexed: 1, plain: 2, texture: 3, unit: 4 }

/** key = op * 2^22 + which: the record, its default, and when it is applied. */
function keep (c: Ctx, op: number, which: number, words: number[], standard: number[] | undefined, rank = RANK.plain): void {
  const key = op * 0x400000 + which
  const old = c.state.get(key)
  if (old !== undefined) {
    if (old.words.length === words.length) old.words.set(words); else old.words = Uint32Array.from(words)
    old.op = op
  } else if (c.state.size < LIMITS.state) c.state.set(key, { op, words: Uint32Array.from(words), rank, standard: standard === undefined ? undefined : Uint32Array.from(standard) })
}

type Note = (c: Ctx, a: Args) => void

const PLAIN: Array<[number, number, number[]]> = [
  [OP.glBlendColor, 4, [0, 0, 0, 0]], [OP.glClearColor, 4, [0, 0, 0, 0]], [OP.glClearDepthf, 1, [bits(1)]], [OP.glClearStencil, 1, [0]],
  [OP.glColorMask, 4, [1, 1, 1, 1]], [OP.glCullFace, 1, [gl.BACK]], [OP.glDepthFunc, 1, [gl.LESS]], [OP.glDepthMask, 1, [1]],
  [OP.glDepthRangef, 2, [0, bits(1)]], [OP.glFrontFace, 1, [gl.CCW]], [OP.glLineWidth, 1, [bits(1)]], [OP.glPolygonOffset, 2, [0, 0]],
  [OP.glSampleCoverage, 2, [bits(1), 0]], [OP.glUseProgram, 1, [0]], [OP.glBindVertexArray, 1, [0]],
]

const notes = new Map<number, Note>()
for (const [op, n, standard] of PLAIN) notes.set(op, (c, a) => { keep(c, op, 0, Array.from({ length: n }, (_, i) => a.u(i)), standard, op === OP.glBindVertexArray ? RANK.early : RANK.plain) })

notes.set(OP.glEnable, (c, a) => { keep(c, OP.glEnable, a.u(0), [a.u(0)], a.u(0) === gl.DITHER ? [a.u(0)] : undefined) })
notes.set(OP.glDisable, (c, a) => { keep(c, OP.glEnable, a.u(0), [a.u(0)], a.u(0) === gl.DITHER ? [a.u(0)] : undefined); const s = c.state.get(OP.glEnable * 0x400000 + a.u(0)); if (s !== undefined) s.op = OP.glDisable })
const blendFunc = (c: Ctx, w: number[]): void => { keep(c, OP.glBlendFuncSeparate, 0, w, [gl.ONE, gl.ZERO, gl.ONE, gl.ZERO]) }
notes.set(OP.glBlendFunc, (c, a) => { blendFunc(c, [a.u(0), a.u(1), a.u(0), a.u(1)]) })
notes.set(OP.glBlendFuncSeparate, (c, a) => { blendFunc(c, [a.u(0), a.u(1), a.u(2), a.u(3)]) })
const blendEquation = (c: Ctx, w: number[]): void => { keep(c, OP.glBlendEquationSeparate, 0, w, [gl.FUNC_ADD, gl.FUNC_ADD]) }
notes.set(OP.glBlendEquation, (c, a) => { blendEquation(c, [a.u(0), a.u(0)]) })
notes.set(OP.glBlendEquationSeparate, (c, a) => { blendEquation(c, [a.u(0), a.u(1)]) })
const faces = (face: number): number[] => face === gl.FRONT_AND_BACK ? [gl.FRONT, gl.BACK] : [face]
const stencil = (op: number, c: Ctx, face: number, rest: number[], standard: number[]): void => { for (const f of faces(face)) keep(c, op, f, [f, ...rest], [f, ...standard]) }
notes.set(OP.glStencilFunc, (c, a) => { stencil(OP.glStencilFuncSeparate, c, gl.FRONT_AND_BACK, [a.u(0), a.u(1), a.u(2)], [gl.ALWAYS, 0, ALL]) })
notes.set(OP.glStencilFuncSeparate, (c, a) => { stencil(OP.glStencilFuncSeparate, c, a.u(0), [a.u(1), a.u(2), a.u(3)], [gl.ALWAYS, 0, ALL]) })
notes.set(OP.glStencilMask, (c, a) => { stencil(OP.glStencilMaskSeparate, c, gl.FRONT_AND_BACK, [a.u(0)], [ALL]) })
notes.set(OP.glStencilMaskSeparate, (c, a) => { stencil(OP.glStencilMaskSeparate, c, a.u(0), [a.u(1)], [ALL]) })
notes.set(OP.glStencilOp, (c, a) => { stencil(OP.glStencilOpSeparate, c, gl.FRONT_AND_BACK, [a.u(0), a.u(1), a.u(2)], [gl.KEEP, gl.KEEP, gl.KEEP]) })
notes.set(OP.glStencilOpSeparate, (c, a) => { stencil(OP.glStencilOpSeparate, c, a.u(0), [a.u(1), a.u(2), a.u(3)], [gl.KEEP, gl.KEEP, gl.KEEP]) })
for (const op of [OP.glViewport, OP.glScissor]) notes.set(op, (c, a) => { keep(c, op, 0, [a.u(0), a.u(1), a.u(2), a.u(3)], undefined) })
notes.set(OP.glHint, (c, a) => { keep(c, OP.glHint, a.u(0), [a.u(0), a.u(1)], [a.u(0), gl.DONT_CARE]) })
notes.set(OP.glPixelStorei, (c, a) => { keep(c, OP.glPixelStorei, a.u(0), [a.u(0), a.u(1)], [a.u(0), a.u(0) === 0x0cf5 || a.u(0) === 0x0d05 ? 4 : 0]) })
notes.set(OP.glActiveTexture, (c, a) => { keep(c, OP.glActiveTexture, 0, [a.u(0)], [gl.TEXTURE0], RANK.unit) })
// Bindings. A texture's unit is the active one, so it is kept by unit and target.
const unit = (c: Ctx): number => c.state.get(OP.glActiveTexture * 0x400000)?.words[0] ?? gl.TEXTURE0
notes.set(OP.glBindTexture, (c, a) => { const u = unit(c); keep(c, OP.glBindTexture, ((u - gl.TEXTURE0) << 16) | a.u(0), [a.u(0), a.u(1), u], [a.u(0), 0, u], RANK.texture) })
notes.set(OP.glBindSampler, (c, a) => { keep(c, OP.glBindSampler, a.u(0), [a.u(0), a.u(1)], [a.u(0), 0]) })
notes.set(OP.glBindBuffer, (c, a) => { if (a.u(0) !== 0x8893) keep(c, OP.glBindBuffer, a.u(0), [a.u(0), a.u(1)], [a.u(0), 0]) })
notes.set(OP.glBindBufferBase, (c, a) => { keep(c, OP.glBindBufferBase, (a.u(0) << 8) | a.u(1), [a.u(0), a.u(1), a.u(2)], [a.u(0), a.u(1), 0], RANK.indexed) })
notes.set(OP.glBindBufferRange, (c, a) => {
  const which = (a.u(0) << 8) | a.u(1)
  keep(c, OP.glBindBufferBase, which, [a.u(0), a.u(1), a.u(2)], [a.u(0), a.u(1), 0], RANK.indexed)
  const s = c.state.get(OP.glBindBufferBase * 0x400000 + which)
  if (s !== undefined) { s.op = OP.glBindBufferRange; s.words = Uint32Array.from([a.u(0), a.u(1), a.u(2), a.u(3), a.u(4)]) }
})
// The feedback object comes back before the buffers, which are bound into it.
for (const op of [OP.glBindFramebuffer, OP.glBindRenderbuffer, OP.glBindTransformFeedback])
  notes.set(op, (c, a) => {
    const target = a.u(0)
    if (op === OP.glBindFramebuffer && target !== 0x8d40 && target !== 0x8ca8 && target !== 0x8ca9) return
    if (op === OP.glBindFramebuffer && target === 0x8d40) { keep(c, op, 0x8ca8, [0x8ca8, a.u(1)], [0x8ca8, 0]); keep(c, op, 0x8ca9, [0x8ca9, a.u(1)], [0x8ca9, 0]) } else keep(c, op, target, [target, a.u(1)], [target, 0], op === OP.glBindTransformFeedback ? RANK.early : RANK.plain)
  })
for (const op of [OP.glVertexAttrib1f, OP.glVertexAttrib2f, OP.glVertexAttrib3f, OP.glVertexAttrib4f, OP.glVertexAttrib1fv, OP.glVertexAttrib2fv, OP.glVertexAttrib3fv, OP.glVertexAttrib4fv, OP.glVertexAttribI4i, OP.glVertexAttribI4ui, OP.glVertexAttribI4iv, OP.glVertexAttribI4uiv])
  notes.set(op, (c, a) => {
    keep(c, OP.glVertexAttrib4f, a.u(0), Array.from({ length: a.words }, (_, i) => a.u(i)), [a.u(0), 0, 0, 0, bits(1)])
    const s = c.state.get(OP.glVertexAttrib4f * 0x400000 + a.u(0))
    if (s !== undefined) s.op = op
  })

/** The table with each state-setting call also noted. */
export function noted (table: Table): Table {
  for (const [op, note] of notes) {
    const entry = table[op]
    if (entry === undefined) continue
    table[op] = { words: entry.words, run: (c, a) => { note(c, a); return entry.run(c, a) } }
  }
  return table
}

/** The texture name the context has bound to `target` at its active unit. */
export const boundTexture = (c: Ctx, target: number): number => c.state.get(OP.glBindTexture * 0x400000 + (((unit(c) - gl.TEXTURE0) << 16) | target))?.words[1] ?? 0

/** The calls that name an object: the kind, and which word. */
const NAMES = new Map<number, [Kind, number]>([[OP.glUseProgram, ['program', 0]], [OP.glBindVertexArray, ['vertexArray', 0]], [OP.glBindTexture, ['texture', 1]],
  [OP.glBindSampler, ['sampler', 1]], [OP.glBindBuffer, ['buffer', 1]], [OP.glBindBufferBase, ['buffer', 2]], [OP.glBindBufferRange, ['buffer', 2]],
  [OP.glBindFramebuffer, ['framebuffer', 1]], [OP.glBindRenderbuffer, ['renderbuffer', 1]], [OP.glBindTransformFeedback, ['transformFeedback', 1]]])
/** Whether the same words are another object in `to` than in `from`. */
function another (from: Ctx, to: Ctx, s: Setting): boolean {
  const [kind, word] = NAMES.get(s.op) ?? []
  const name = word === undefined ? 0 : s.words[word] as number
  // Texture 0 of a target is a context's own too, and WebGL has none.
  if (kind === undefined || (name === 0 && kind !== 'texture')) return false
  return name === 0 || !to.shares(from, kind) || (kind === 'buffer' && name >= STREAMS)
}

/** A name was deleted: no context puts it back. */
export function forget (contexts: Iterable<Ctx>, ops: readonly number[], name: number): void {
  for (const c of contexts)
    for (const [key, s] of c.state) if (ops.includes(s.op) && s.words[NAMES.get(s.op)?.[1] ?? 1] === name) c.state.delete(key)
}

/** Puts `to`'s state on the context `from` left. Only what differs is called. */
export function change (from: Ctx, to: Ctx, table: Table): void {
  const calls: Setting[] = []
  for (const [key, mine] of to.state) {
    const theirs = from.state.get(key)
    if (theirs === undefined || theirs.op !== mine.op || theirs.words.length !== mine.words.length || theirs.words.some((w, i) => w !== mine.words[i]) || another(from, to, mine)) calls.push(mine)
  }
  for (const [key, theirs] of from.state) {
    if (to.state.has(key)) continue
    if (theirs.op === OP.glEnable && theirs.standard === undefined) calls.push({ ...theirs, op: OP.glDisable })
    else if (theirs.standard !== undefined) {
      // The default of a setting is written for one call of those that make it.
      const op = theirs.op === OP.glDisable ? OP.glEnable : theirs.op === OP.glBindBufferRange ? OP.glBindBufferBase : Math.floor(key / 0x400000) === OP.glVertexAttrib4f ? OP.glVertexAttrib4f : theirs.op
      calls.push({ ...theirs, op, words: theirs.standard })
    }
  }
  calls.sort((a, b) => a.rank - b.rank)
  const gl = to.gl
  for (const s of calls) {
    const entry = table[s.op]
    if (entry === undefined) continue
    if (s.op === OP.glBindTexture) { gl.activeTexture(s.words[2] as number); to.bindTexture(s.words[0] as number, s.words[1] as number) } else void entry.run(to, madeArgs(s.words))
  }
  if (calls.some(s => s.op === OP.glBindTexture)) gl.activeTexture(unit(to))
}
