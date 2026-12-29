// The display's end of one command ring (gpu/ring.h): records are done in order, and a call is answered
// once its handler's promise settles. Nothing polls: an empty ring waits with Atomics.waitAsync.

import { fail, Reader, RING, STATUS } from './wire.ts'

/** Answers a call with the words to put in the reply area, or nothing for a plain record. */
export type Handler = (op: number, args: Reader, sync: boolean) => void | Uint32Array | Promise<void | Uint32Array>

const SLICE_MS = 8

/** A turn of the event loop without the delay a timer has. One channel for all: one made for each turn can be collected before it delivers. */
let channel: MessageChannel | undefined
const waiting: (() => void)[] = []
const breathe = async (): Promise<void> => await new Promise(resolve => {
  if (channel === undefined) {
    channel = new MessageChannel()
    channel.port1.onmessage = () => { waiting.shift()?.() }
  }
  waiting.push(resolve)
  channel.port2.postMessage(0)
})

export class RingServer {
  private readonly memory: WebAssembly.Memory
  private readonly base: number
  // Taken once: a shared memory only grows, so views of the ring stay good, and a new buffer for each record costs.
  private readonly words: Int32Array
  private readonly data: Uint32Array
  private readonly statuses: Int32Array
  private closed = false

  constructor (memory: WebAssembly.Memory, base: number, conn: number) {
    this.memory = memory
    this.base = base
    memory.grow(0)
    if (base < 0 || base % 8 !== 0 || base + RING.fileBytes > memory.buffer.byteLength) fail('the ring is outside the program')
    this.words = new Int32Array(memory.buffer, base, RING.headerBytes / 4)
    this.data = new Uint32Array(memory.buffer, base + RING.dataAt, RING.bytes / 4)
    this.statuses = new Int32Array(memory.buffer, base + STATUS.at, 16)
    const head = this.words
    if (head[0] !== RING.magic || head[1] !== RING.version || head[RING.api / 4] !== RING.apiVk || head[RING.ringBytes / 4] !== RING.bytes) {
      fail('not a Vulkan ring of this version')
    }
    head[RING.conn / 4] = conn
    // The program's addresses are this memory's only when the ring lies where the program says it does.
    head[RING.flags / 4] = head[RING.self / 4] === base ? RING.direct : 0
  }

  private head (): Int32Array { return this.words }

  private store (at: number, value: number, wake: boolean): void {
    const head = this.head()
    Atomics.store(head, at / 4, value | 0)
    if (wake) Atomics.notify(head, at / 4)
  }

  /** Tells the program that nothing it draws is seen, or is again. */
  hush (on: boolean): void {
    if (!this.closed) this.store(RING.unseen, on ? 1 : 0, true)
  }

  /** One of the words the program waits on. */
  status (word: number, value: number): void {
    if (this.closed) return
    Atomics.store(this.statuses, word, value | 0)
    Atomics.notify(this.statuses, STATUS.completed)
  }

  async run (handle: Handler): Promise<void> {
    const i = (at: number): number => at / 4
    this.store(RING.state, RING.ready, true)
    let tail = 0
    let done = 0
    let since = performance.now()
    while (!this.closed) {
      // A program that never stops writing must not keep the display Worker from everything else.
      if (performance.now() - since > SLICE_MS) { await breathe(); since = performance.now(); continue }
      const head = this.head()
      const written = Atomics.load(head, i(RING.head)) >>> 0
      if (written === tail) {
        Atomics.store(head, i(RING.serverAsleep), 1)
        const wait = Atomics.waitAsync(head, i(RING.head), tail | 0)
        if (wait.async) await wait.value
        since = performance.now()
        Atomics.store(head, i(RING.serverAsleep), 0)
        continue
      }
      const at = tail % RING.bytes
      const data = this.data
      const word = data[at / 4] ?? 0
      const op = word & 0xffff
      const sync = ((word >>> 16) & RING.sync) !== 0
      const bytes = data[at / 4 + 1] ?? 0
      if (bytes < 8 || bytes % 8 !== 0 || at + bytes > RING.bytes || bytes > ((written - tail) >>> 0)) fail('a record of a wrong size')
      if (op !== 0) {
        // A copy: the program cannot change a record that has been looked at.
        const args = new Reader(data.slice(at / 4 + 2, (at + bytes) / 4))
        const answered = handle(op, args, sync)
        const reply = answered instanceof Promise ? await answered : answered
        if (this.closed) return
        if (reply !== undefined) {
          new Uint32Array(this.data.buffer, this.base + RING.replyAt, RING.replyBytes / 4).set(reply)
        }
      }
      tail = (tail + bytes) >>> 0
      this.store(RING.tail, tail, Atomics.load(this.head(), i(RING.clientAsleep)) !== 0)
      if (sync) this.store(RING.done, ++done, true)
    }
  }

  /** The connection is over: the program finds the ring dead. */
  close (): void {
    if (this.closed) return
    this.closed = true
    this.store(RING.state, RING.dead, true)
    Atomics.notify(this.statuses, STATUS.completed)
    const head = this.head()
    Atomics.notify(head, RING.head / 4)
    Atomics.notify(head, RING.tail / 4)
    Atomics.notify(head, RING.done / 4)
  }
}
