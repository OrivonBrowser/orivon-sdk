// What a program's images and buffers take on the card, counted as they are made: WebGL answers nothing when the card
// is full, and its process then ends with every context of the page. Past the bound a call is not made and the program
// is told GL_OUT_OF_MEMORY. The sizes are estimates that err upward.
import { OP } from './gen/ops.ts'
import { budget, type Ctx, type Group } from './group.ts'
import { NULL_DATA } from './layout.ts'
import type { Args, Table } from './wire.ts'

/** KiB of one program, all its contexts together. */
export const PROGRAM_KIB = 2 * 1024 * 1024
export const OUT_OF_MEMORY = 0x0505

const held = new Map<Group, Map<object, Map<string, number>>>()
let total = 0

/** Makes `slot` of `object` take `bytes`; false, and nothing changed, past the program's or the page's bound. */
export function charge (group: Group, object: object, slot: string, bytes: number): boolean {
  let objects = held.get(group)
  if (objects === undefined) held.set(group, objects = new Map())
  let slots = objects.get(object)
  const kib = Math.ceil(bytes / 1024), delta = kib - (slots?.get(slot) ?? 0)
  if (delta > 0 && (total + delta > PROGRAM_KIB || !budget.take('kib', delta))) return false
  if (delta < 0) budget.give('kib', -delta)
  total += delta
  if (slots === undefined) objects.set(object, slots = new Map())
  slots.set(slot, kib)
  return true
}

function forget (kib: number): void {
  total -= kib
  budget.give('kib', kib)
}

/** The object was deleted. */
export function release (group: Group, object: object): void {
  const slots = held.get(group)?.get(object)
  if (slots === undefined) return
  held.get(group)?.delete(object)
  forget([...slots.values()].reduce((a, b) => a + b, 0))
}

/** The group's WebGL context is given back. */
export function releaseAll (group: Group): void {
  for (const object of [...held.get(group)?.keys() ?? []]) release(group, object)
  held.delete(group)
}

export const taken = (): number => total

// Bytes a texel takes, by sized internal format; what is not here is taken for 4.
const TEXEL: Record<number, number> = {
  0x8229: 1, 0x8f94: 1, 0x8231: 1, 0x8232: 1, // R8
  0x822b: 2, 0x8d62: 2, 0x8056: 2, 0x8057: 2, 0x822d: 2, 0x81a5: 2, // RG8, RGB565, RGBA4, RGB5_A1, R16F, DEPTH16
  0x881a: 8, 0x881b: 8, 0x8230: 8, 0x8cad: 8, 0x8d76: 8, 0x8d88: 8, // RGBA16F, RGB16F, RG32F, D32F_S8, RGBA16UI, RGBA16I
  0x8814: 16, 0x8815: 16, 0x8d70: 16, 0x8d82: 16, // RGBA32F, RGB32F, RGBA32UI, RGBA32I
}
export function texel (internal: number, type = 0): number {
  const sized = TEXEL[internal]
  if (sized !== undefined) return sized
  // An unsized format takes its size from the type.
  if (internal >= 0x1903 && internal <= 0x190a) return type === 0x1406 ? 16 : type === 0x140b || type === 0x8d61 ? 8 : 4
  return 4
}

const BOUND: Record<number, number> = { 0x0de1: 0x8069, 0x806f: 0x806a, 0x8c1a: 0x8c1d, 0x8513: 0x8514 }
const FACE = 0x8515
/** The texture that `target` names, or null where the call is WebGL's to refuse. */
function texture (c: Ctx, target: number): object | null {
  const face = target >= FACE && target < FACE + 6
  const binding = BOUND[face ? 0x8513 : target]
  return binding === undefined ? null : c.gl.getParameter(binding) as object | null
}
const BUFFER: Record<number, number> = { 0x8892: 0x8894, 0x8893: 0x8895, 0x8f36: 0x8f36, 0x8f37: 0x8f37, 0x88eb: 0x88ed, 0x88ec: 0x88ef, 0x8a11: 0x8a28, 0x8c8e: 0x8c8f }

/** Wraps the calls that make something on the card: one that would pass the bound is not made. */
export function memoryCalls (t: Table, say: (what: string) => void): void {
  const bound = (op: number, fits: (c: Ctx, a: Args) => boolean): void => {
    const entry = t[op]
    if (entry === undefined) return
    t[op] = {
      words: entry.words,
      run: (c, a) => {
        if (fits(c, a)) return entry.run(c, a)
        c.fail(OUT_OF_MEMORY)
        say(`the program's images and buffers on the card are at their bound (${PROGRAM_KIB / 1024 / 1024} GiB): GL_OUT_OF_MEMORY`)
        return undefined
      },
    }
  }
  // No card has a larger side: such an image is WebGL's to refuse, as a wrong size and not for want of memory.
  const SIDE = 32768
  const image = (op: number, at: (a: Args) => { target: number, level: number, bytes: number }, side = 3): void => {
    bound(op, (c, a) => {
      const { target, level, bytes } = at(a), object = texture(c, target)
      return object === null || a.i(side) > SIDE || a.i(side + 1) > SIDE || charge(c.group, object, `${target}.${level}`, bytes)
    })
  }
  const area = (w: number, h: number, d = 1): number => Math.max(w, 0) * Math.max(h, 0) * Math.max(d, 0)
  image(OP.glTexImage2D, a => ({ target: a.u(0), level: a.i(1), bytes: area(a.i(3), a.i(4)) * texel(a.u(2), a.u(7)) }))
  image(OP.glTexImage3D, a => ({ target: a.u(0), level: a.i(1), bytes: area(a.i(3), a.i(4), a.i(5)) * texel(a.u(2), a.u(8)) }))
  image(OP.glCopyTexImage2D, a => ({ target: a.u(0), level: a.i(1), bytes: area(a.i(5), a.i(6)) * texel(a.u(2)) }), 5)
  // A compressed block is at most a byte a texel.
  image(OP.glCompressedTexImage2D, a => ({ target: a.u(0), level: a.i(1), bytes: area(a.i(3), a.i(4)) }))
  image(OP.glCompressedTexImage3D, a => ({ target: a.u(0), level: a.i(1), bytes: area(a.i(3), a.i(4), a.i(5)) }))
  // Storage: all levels at once, a third more than the first, and a cube is six of them.
  image(OP.glTexStorage2D, a => ({ target: a.u(0), level: 0, bytes: area(a.i(3), a.i(4), a.u(0) === 0x8513 ? 6 : 1) * texel(a.u(2)) * (a.i(1) > 1 ? 4 / 3 : 1) }))
  image(OP.glTexStorage3D, a => ({ target: a.u(0), level: 0, bytes: area(a.i(3), a.i(4), a.i(5)) * texel(a.u(2)) * (a.i(1) > 1 ? 4 / 3 : 1) }))
  bound(OP.glGenerateMipmap, (c, a) => {
    const object = texture(c, a.u(0))
    if (object === null) return true
    const slots = held.get(c.group)?.get(object)
    const base = [...slots ?? []].filter(([slot]) => slot.endsWith('.0')).reduce((sum, [, kib]) => sum + kib, 0)
    return charge(c.group, object, 'mips', base * 1024 / 3)
  })
  const renderbuffer = (op: number, samples: (a: Args) => number, first: number): void => {
    bound(op, (c, a) => {
      const object = c.gl.getParameter(c.gl.RENDERBUFFER_BINDING) as object | null
      return object === null || charge(c.group, object, 'storage', area(a.i(first + 1), a.i(first + 2)) * texel(a.u(first)) * Math.max(1, samples(a)))
    })
  }
  renderbuffer(OP.glRenderbufferStorage, () => 1, 1)
  renderbuffer(OP.glRenderbufferStorageMultisample, a => a.i(1), 2)
  bound(OP.glBufferData, (c, a) => {
    const binding = BUFFER[a.u(0)]
    const object = binding === undefined ? null : c.gl.getParameter(binding) as object | null
    return object === null || charge(c.group, object, 'data', a.u(2) === NULL_DATA ? a.u(3) : a.u(2))
  })
}
