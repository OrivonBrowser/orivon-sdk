// Reading a memory file that the program filled with write() and never mapped: there is no view of it, so the kernel is
// asked, and answers with `bytes`.
import { READ_MOST, type FromHost, type MemoryView, type ToHost } from './seams.js'

export type Bytes = Extract<FromHost, { type: 'bytes' }>

export class Reads {
  private readonly waiting = new Map<string, ((bytes: Uint8Array) => void)[]>()

  private readonly post: (message: ToHost) => void
  constructor (post: (message: ToHost) => void) {
    this.post = post
  }

  /**
   * Gives `done` a view of [offset, offset + length) of the file, in a memory of its own; what the file lacks reads as
   * zeros. The caller bounds `length`.
   */
  view (file: number, offset: number, length: number, done: (views: MemoryView[]) => void): void {
    const pages = Math.ceil(length / 65536)
    const memory = new WebAssembly.Memory({ initial: pages, maximum: pages, shared: true })
    let left = Math.ceil(length / READ_MOST)
    for (let at = 0; at < length; at += READ_MOST) {
      const key = `${file}:${offset + at}`
      const queue = this.waiting.get(key) ?? []
      this.waiting.set(key, queue)
      queue.push((bytes) => {
        new Uint8Array(memory.buffer).set(bytes.subarray(0, Math.min(length - at, READ_MOST)), at)
        if (--left === 0) done([{ memory, address: 0, offset, length }])
      })
      this.post({ type: 'read', file, offset: offset + at, length: Math.min(length - at, READ_MOST) })
    }
  }

  take ({ file, offset, bytes }: Bytes): void {
    const key = `${file}:${offset}`
    const queue = this.waiting.get(key)
    queue?.shift()?.(bytes)
    if (queue !== undefined && queue.length === 0) this.waiting.delete(key)
  }
}
