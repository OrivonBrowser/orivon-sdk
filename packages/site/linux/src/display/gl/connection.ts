// One program's ring: its records are done in order, a few milliseconds at a time.
import type { MemoryView } from '../../seams.ts'
import { OP } from './gen/ops.ts'
import { scalarCalls } from './gen/calls.ts'
import { dataCalls } from './calls-data.ts'
import { bufferCalls } from './calls-buffers.ts'
import { textureCalls } from './calls-texture.ts'
import { programCalls } from './calls-program.ts'
import { getCalls, type Answer } from './calls-get.ts'
import { eglCalls, type Display, type Frames, type Plain } from './calls-egl.ts'
import { noted } from './state.ts'
import { memoryCalls } from './memory.ts'
import { refusedCalls } from './refused.ts'
import { integerCalls } from './integer.ts'
import { derivativeCalls } from './derivatives.ts'
import { aliasingCalls } from './aliasing.ts'
import { swizzleCalls } from './swizzle.ts'
import { blockCalls } from './blocks.ts'
import { feedbackCalls } from './feedback.ts'
import { parkedFeedbackCalls } from './parked-feedback.ts'
import { NoObject, type Ctx, type Surface, type Group } from './group.ts'
import { Args, BadRecord, breathe, type Table } from './wire.ts'
import { RING } from './layout.ts'

const SLICE_MS = 8

export class Connection implements Display {
  readonly contexts = new Map<number, Ctx>()
  readonly surfaces = new Map<number, Surface>()
  readonly images = new Map<number, { group: Group, texture: WebGLTexture }>()
  current: Ctx | undefined
  readonly conn: number
  readonly frames: Frames
  readonly say: (what: string) => void
  private view: MemoryView
  private readonly table: Table = []
  private readonly plain: Plain = []
  private readonly args: Args
  private words = new Int32Array(0)
  private buffer: ArrayBufferLike = new ArrayBuffer(0)
  private start = 0
  private tail = 0
  private done = 0
  dead = false
  private direct = false
  private unseen = false
  /** Set when the memory may be another than the one looked at. */
  private stale = true

  constructor (conn: number, view: MemoryView, frames: Frames, say: (what: string) => void) {
    this.conn = conn; this.view = view; this.frames = frames; this.say = say
    this.args = new Args(end => {
      if (!this.direct) return undefined
      if (end > this.view.memory.buffer.byteLength) this.view.memory.grow(0)
      return new Uint8Array(this.view.memory.buffer)
    })
    const told = new Set<string>()
    const once = (what: string): void => { if (!told.has(what)) { told.add(what); say(what) } }
    scalarCalls(this.table)
    dataCalls(this.table)
    bufferCalls(this.table, once)
    textureCalls(this.table, n => new Uint8Array(this.buffer, this.start + RING.REPLY_AT, Math.min(n, RING.REPLY_BYTES)))
    programCalls(this.table, () => this.contexts.values(), once)
    getCalls(this.table, a => { this.reply(a) }, once)
    eglCalls(this.table, this.plain, this)
    integerCalls(this.table)
    derivativeCalls(this.table)
    aliasingCalls(this.table, once)
    swizzleCalls(this.table, once)
    blockCalls(this.table, once)
    feedbackCalls(this.table, once)
    parkedFeedbackCalls(this.table)
    refusedCalls(noted(this.table), once)
    memoryCalls(this.table, once)
  }

  /** The program's memory has grown, or the ring was mapped somewhere else. */
  moved (view: MemoryView): void { this.view = view; this.buffer = new ArrayBuffer(0); this.stale = true }

  /** Tells the program that nothing it draws is seen, or is again. */
  hush (on: boolean): void {
    this.unseen = on
    if (this.words.length === 0 || this.dead) return
    this.put(RING.UNSEEN, on ? 1 : 0)
    this.wake(RING.UNSEEN)
  }

  private refresh (): void {
    this.stale = false
    this.view.memory.grow(0)
    const buffer = this.view.memory.buffer
    if (buffer === this.buffer) return
    this.buffer = buffer
    this.start = this.view.address - this.view.offset
    if (this.start < 0 || this.start % 8 !== 0 || this.start + RING.DATA_AT > buffer.byteLength) throw new BadRecord('a ring outside the memory')
    this.words = new Int32Array(buffer, this.start, RING.HEADER_BYTES / 4)
  }

  private word (at: number): number { return Atomics.load(this.words, at / 4) >>> 0 }
  private put (at: number, value: number): void { Atomics.store(this.words, at / 4, value | 0) }
  private wake (at: number): void { Atomics.notify(this.words, at / 4) }

  get asksErrors (): boolean { return this.word(RING.ASKS) !== 0 }
  late (error: number): void { Atomics.compareExchange(this.words, RING.ERROR / 4, 0, error) }

  answer (word: number): void { new Uint32Array(this.buffer, this.start + RING.REPLY_AT, 1)[0] = word }

  private reply (a: Answer): void {
    const text = new TextEncoder().encode(a.text ?? '')
    const numbers = a.numbers.slice(0, 1024), room = RING.REPLY_BYTES - 8 - numbers.length * 8
    const out = new DataView(this.buffer, this.start + RING.REPLY_AT)
    out.setUint32(0, numbers.length, true)
    out.setUint32(4, Math.min(text.length, room), true)
    numbers.forEach((n, i) => { out.setFloat64(8 + i * 8, n, true) })
    new Uint8Array(this.buffer, this.start + RING.REPLY_AT + 8 + numbers.length * 8).set(text.subarray(0, room))
  }

  close (): void {
    if (this.dead) return
    this.dead = true
    if (this.words.length > 0) { this.put(RING.STATE, RING.DEAD); this.wake(RING.STATE); this.wake(RING.DONE); this.wake(RING.TAIL); this.wake(RING.HEAD) }
    for (const c of this.contexts.values()) c.group.end()
    this.contexts.clear(); this.surfaces.clear(); this.images.clear()
  }

  /** Checks the header and serves the ring until the connection ends. */
  async run (): Promise<void> {
    try {
      this.refresh()
      if (this.word(RING.MAGIC) !== RING.MAGIC_VALUE || this.word(RING.VERSION) !== RING.VERSION_VALUE || this.word(RING.BYTES) === 0) throw new BadRecord('not a ring of this version')
      const size = this.word(RING.BYTES)
      if ((size & (size - 1)) !== 0 || size > 1 << 24 || this.start + RING.DATA_AT + size > this.buffer.byteLength) throw new BadRecord('a ring of a wrong size')
      this.direct = this.word(RING.SELF) === this.start
      this.tail = this.word(RING.TAIL); this.done = this.word(RING.DONE)
      this.put(RING.CONN, this.conn); this.put(RING.FLAGS, this.direct ? RING.DIRECT : 0); this.put(RING.UNSEEN, this.unseen ? 1 : 0)
      this.put(RING.STATE, RING.READY); this.wake(RING.STATE)
      await this.serve(size)
    } catch (error) {
      this.say(`the graphics connection ${this.conn} ends: ${error instanceof Error ? error.message : String(error)}`)
      this.close()
    }
  }

  private async serve (size: number): Promise<void> {
    let since = performance.now()
    while (!this.dead) {
      // Once a wake-up, not once a record.
      if (this.stale) this.refresh()
      const head = this.word(RING.HEAD)
      if (head === this.tail) {
        this.put(RING.SERVER_ASLEEP, 1)
        const wait = Atomics.waitAsync(this.words, RING.HEAD / 4, head | 0)
        if (wait.async) await wait.value
        this.stale = true
        since = performance.now()
        continue
      }
      const pending = this.record(size, (head - this.tail) >>> 0)
      if (pending !== undefined) { await pending; this.stale = true; since = performance.now() }
      if (performance.now() - since > SLICE_MS) { await breathe(); this.stale = true; since = performance.now() }
    }
  }

  /** Does the record at the tail; a promise where it has to wait. */
  private record (size: number, available: number): Promise<void> | undefined {
    const offset = this.tail & (size - 1), at = this.start + RING.DATA_AT + offset
    const view = new DataView(this.buffer, at, 8)
    const op = view.getUint16(0, true), flags = view.getUint16(2, true), bytes = view.getUint32(4, true)
    if (bytes < 8 || bytes % 8 !== 0 || bytes > size - offset || bytes > available) throw new BadRecord(`a record of ${bytes} bytes`)
    const finish = (): void => {
      this.tail = (this.tail + bytes) >>> 0
      this.put(RING.TAIL, this.tail)
      if (this.word(RING.CLIENT_ASLEEP) !== 0) this.wake(RING.TAIL)
      if ((flags & RING.SYNC) !== 0) { this.done = (this.done + 1) >>> 0; this.put(RING.DONE, this.done); this.wake(RING.DONE) }
    }
    if (op === RING.OP_PAD) { finish(); return undefined }
    this.args.over(this.buffer, at + 8, bytes - 8)
    const plain = this.plain[op], entry = this.table[op]
    try {
      if (plain !== undefined) {
        if (this.args.words < plain.words) throw new BadRecord(`operation ${op} is too short`)
        const pending = plain.run(this.args)
        if (pending !== undefined) return pending.catch(e => { this.refused(e, this.current, op) }).then(finish)
      } else {
        if (entry === undefined) throw new BadRecord(`no operation ${op}`)
        if (this.args.words < entry.words) throw new BadRecord(`operation ${op} is too short`)
        const c = this.current
        if (c === undefined) { if ((flags & RING.SYNC) !== 0) this.answer(0) } else {
          const pending = entry.run(c, this.args)
          if (pending !== undefined) return pending.catch(e => { this.refused(e, c, op) }).then(finish)
        }
      }
    } catch (error) {
      this.refused(error, this.current, op)
    }
    finish()
    return undefined
  }

  /** A call WebGL or the names refused leaves an error for glGetError; a bad record ends the connection. */
  private refused (error: unknown, c: Ctx | undefined, op: number): void {
    if (error instanceof BadRecord) throw error
    if (op === OP.Get) this.reply({ numbers: [] })
    if (error instanceof NoObject) return
    c?.fail(0x0502)
    this.say(`call ${op} was refused: ${error instanceof Error ? error.message : String(error)}`)
  }
}
