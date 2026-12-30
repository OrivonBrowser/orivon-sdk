// What all the decoder Workers of a page hold together on the graphics card. Each is its own thread, so the sums are in
// shared memory; a slot keeps what one Worker holds, to be given back when it is ended from outside.

export const SLOTS = 16
/** A program here is one started program with all the processes it started: they share what it may hold, and what
 *  all programs of a page hold together is bounded too. `contexts`: WebGL contexts beside the renderer's. `kib`:
 *  OpenGL's images and buffers. `vulkan`: Vulkan connections. */
export const PAGE = { contexts: 16, kib: 4 * 1024 * 1024, vulkan: 128 } as const
export const PROGRAM = { contexts: 4, kib: 2 * 1024 * 1024, vulkan: 8 } as const
export type Held = keyof typeof PAGE

const ORDER: readonly Held[] = ['contexts', 'kib', 'vulkan']
/** One word of each total, then one of each for every slot and for every program. */
export const BYTES = (2 * SLOTS + 1) * ORDER.length * 4
const slotAt = (slot: number): number => (1 + slot) * ORDER.length
const programAt = (program: number): number => (1 + SLOTS + program) * ORDER.length

export class Budget {
  private readonly words: Int32Array
  private readonly slot: number
  private readonly program: number

  constructor (buffer: ArrayBufferLike = new ArrayBuffer(BYTES), slot = 0, program = 0) {
    this.words = new Int32Array(buffer)
    this.slot = slot
    this.program = program
  }

  take (what: Held, n: number): boolean {
    const i = ORDER.indexOf(what)
    const own = programAt(this.program) + i
    if (Atomics.add(this.words, i, n) + n > PAGE[what]) {
      Atomics.sub(this.words, i, n)
      return false
    }
    if (Atomics.add(this.words, own, n) + n > PROGRAM[what]) {
      Atomics.sub(this.words, own, n)
      Atomics.sub(this.words, i, n)
      return false
    }
    Atomics.add(this.words, slotAt(this.slot) + i, n)
    return true
  }

  give (what: Held, n: number): void {
    const i = ORDER.indexOf(what)
    Atomics.sub(this.words, i, n)
    Atomics.sub(this.words, programAt(this.program) + i, n)
    Atomics.sub(this.words, slotAt(this.slot) + i, n)
  }

  total (what: Held): number { return Atomics.load(this.words, ORDER.indexOf(what)) }

  /** Whether the processes of this program hold all one program gets. */
  programFull (what: Held): boolean { return Atomics.load(this.words, programAt(this.program) + ORDER.indexOf(what)) >= PROGRAM[what] }

  /** Gives back everything a slot still holds, of the program it was a process of. */
  static reclaim (buffer: ArrayBufferLike, slot: number, program = 0): void {
    const words = new Int32Array(buffer)
    ORDER.forEach((_, i) => {
      const held = Atomics.exchange(words, slotAt(slot) + i, 0)
      Atomics.sub(words, i, held)
      Atomics.sub(words, programAt(program) + i, held)
    })
  }
}
