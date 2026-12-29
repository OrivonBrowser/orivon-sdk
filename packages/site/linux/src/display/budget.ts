// What all the decoder Workers of a page hold together on the graphics card. Each is its own thread, so the sums are in
// shared memory; a slot keeps what one Worker holds, to be given back when it is ended from outside.

export const SLOTS = 16
/** `contexts`: WebGL contexts beside the renderer's. `kib`: OpenGL's images and buffers. */
export const PAGE = { contexts: 16, kib: 4 * 1024 * 1024 } as const
export type Held = keyof typeof PAGE

const ORDER: readonly Held[] = ['contexts', 'kib']
/** One word of each total, then one of each for every slot. */
export const BYTES = (SLOTS + 1) * ORDER.length * 4

export class Budget {
  private readonly words: Int32Array
  private readonly slot: number

  constructor (buffer: ArrayBufferLike = new ArrayBuffer(BYTES), slot = 0) {
    this.words = new Int32Array(buffer)
    this.slot = slot
  }

  take (what: Held, n: number): boolean {
    const i = ORDER.indexOf(what)
    if (Atomics.add(this.words, i, n) + n > PAGE[what]) {
      Atomics.sub(this.words, i, n)
      return false
    }
    Atomics.add(this.words, (this.slot + 1) * ORDER.length + i, n)
    return true
  }

  give (what: Held, n: number): void {
    const i = ORDER.indexOf(what)
    Atomics.sub(this.words, i, n)
    Atomics.sub(this.words, (this.slot + 1) * ORDER.length + i, n)
  }

  total (what: Held): number { return Atomics.load(this.words, ORDER.indexOf(what)) }

  /** Gives back everything a slot still holds. */
  static reclaim (buffer: ArrayBufferLike, slot: number): void {
    const words = new Int32Array(buffer)
    ORDER.forEach((_, i) => { Atomics.sub(words, i, Atomics.exchange(words, (slot + 1) * ORDER.length + i, 0)) })
  }
}
