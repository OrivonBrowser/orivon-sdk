// The arguments of one record: words, and data either in the record or in the program's memory. Every read is
// checked against the record and the memory; what does not fit ends the connection.
import { FROM_BUFFER, NULL_DATA, RING } from './layout.ts'
import type { Ctx } from './group.ts'

export class BadRecord extends Error {}

/** A turn of the event loop without the delay a timer has: WebGL tells of queries and fences only between tasks. */
const channel = new MessageChannel()
const waiting: Array<() => void> = []
channel.port1.onmessage = () => { waiting.shift()?.() }
export const breathe = async (): Promise<void> => await new Promise(resolve => { waiting.push(resolve); channel.port2.postMessage(0) })

/** The program's memory, when it can be read and written at its own addresses. */
export type Memory = (end: number) => Uint8Array | undefined

export type Data = { kind: 'none' } | { kind: 'offset', offset: number } | { kind: 'bytes', bytes: Uint8Array }

export class Args {
  u32: Uint32Array<ArrayBufferLike> = new Uint32Array(0)
  i32: Int32Array<ArrayBufferLike> = new Int32Array(0)
  f32: Float32Array<ArrayBufferLike> = new Float32Array(0)
  u8: Uint8Array<ArrayBufferLike> = new Uint8Array(0)
  base = 0
  words = 0
  memory: Memory

  constructor (memory: Memory) { this.memory = memory }

  over (buffer: ArrayBufferLike, offset: number, bytes: number): void {
    if (this.u32.buffer !== buffer) {
      this.u32 = new Uint32Array(buffer); this.i32 = new Int32Array(buffer); this.f32 = new Float32Array(buffer); this.u8 = new Uint8Array(buffer)
    }
    this.base = offset >>> 2; this.words = bytes >>> 2
  }

  private at (i: number): number {
    if (i < 0 || i >= this.words) throw new BadRecord(`argument ${i} of ${this.words}`)
    return this.base + i
  }

  u (i: number): number { return this.u32[this.at(i)] as number }
  i (i: number): number { return this.i32[this.at(i)] as number }
  f (i: number): number { return this.f32[this.at(i)] as number }

  /** Bytes [address, address + length) of the program's memory. */
  far (address: number, length: number): Uint8Array {
    const m = this.memory(address + length)
    if (m === undefined || address + length > m.length) throw new BadRecord('an address outside the memory')
    return m.subarray(address, address + length)
  }

  /** Bytes that lie in this record, from word `i` on. */
  here (i: number, length: number): Uint8Array {
    if (length > (this.words - i) * 4) throw new BadRecord('data past the record')
    const start = (this.base + i) * 4
    return this.u8.subarray(start, start + length)
  }

  /** What follows `n` words: the length, the address, the bytes (gpu/gl/core.c, orivon_gl_send). */
  data (n: number): Data {
    const length = this.u(n), address = this.u(n + 1)
    if (length === NULL_DATA) return { kind: 'none' }
    if (length === FROM_BUFFER) return { kind: 'offset', offset: address }
    if (address !== 0) return { kind: 'bytes', bytes: this.far(address, length) }
    if (length > RING.INLINE_MAX) throw new BadRecord('data too long for a record')
    return { kind: 'bytes', bytes: this.here(n + 2, length) }
  }

  bytes (n: number): Uint8Array {
    const d = this.data(n)
    return d.kind === 'bytes' ? d.bytes : new Uint8Array(0)
  }

  text (n: number): string { return new TextDecoder().decode(this.bytes(n).slice()) }
}

export interface Entry { words: number, run: (c: Ctx, a: Args) => void | Promise<void> }
export type Table = Array<Entry | undefined>

/** Arguments made here rather than sent: for state put back when another context is made current. */
export function madeArgs (words: Uint32Array): Args {
  const a = new Args(() => undefined)
  a.over(words.buffer, words.byteOffset, words.length * 4)
  return a
}
