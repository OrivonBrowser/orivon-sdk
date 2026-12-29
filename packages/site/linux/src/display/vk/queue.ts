// Submits. A submit is not answered: what the card wrote into the program's memory is put there, and then
// its serial is stored in the word the program waits on.

import { Commands, type Shared } from './commands.ts'
import type { ProgramMemory } from './memory.ts'
import type { Frame } from './transfer.ts'
import { align, type Buffer, type QueryPool } from './objects.ts'
import { fail, ProtocolError, type Reader } from './wire.ts'

/** The most one submit may send or read back, and the most its command buffers may be. */
const MAX_MOVED = 2 ** 30
const MAX_COMMANDS = 2 ** 26

/** `part`: only the bytes the card changed go back (driver, access.c). */
interface Range { buffer: Buffer, address: number, offset: number, size: number, part: boolean }
export interface Status { completed: (serial: number) => void, lost: () => void }

const PENDING = 256
const RESULT = 16

export class Queue {
  private readonly shared: Shared
  private readonly memory: ProgramMemory
  private readonly log: (text: string) => void
  private readonly status: Status
  private chain: Promise<void> = Promise.resolve()
  private pending = 0
  private readonly spare: GPUBuffer[] = []

  constructor (shared: Shared, memory: ProgramMemory, log: (text: string) => void, status: Status) {
    this.shared = shared
    this.memory = memory
    this.log = log
    this.status = status
  }

  private range (r: Reader): Range {
    const buffer = this.shared.objects.buffers.get(r.u32())
    const [address, marked, size] = r.list(3) as [number, number, number]
    const part = marked % 2 === 1, offset = marked - (marked % 2)
    if (offset % 4 !== 0 || offset + size > buffer.gpu.size) fail('more bytes than the buffer holds')
    return { buffer, address, offset, size, part }
  }

  submit (r: Reader): void {
    const serial = r.u32()
    const [sends, froms, reads, lists] = [r.count(4096), r.count(4096), r.count(4096), r.count(4096)]
    const device = this.shared.device
    let moved = 0
    for (let i = 0; i < sends; i++) {
      const u = this.range(r)
      if ((moved += align(u.size, 4)) > MAX_MOVED) fail('a submit that moves more than 1 GiB')
      const size = align(u.size, 4)
      if (size > 0) device.queue.writeBuffer(u.buffer.gpu, u.offset, this.memory.bytes(u.address, size))
    }
    const sources = new Map<Buffer, number>()
    for (let i = 0; i < froms; i++) sources.set(this.shared.objects.buffers.get(r.u32()), r.u32())
    const readbacks = Array.from({ length: reads }, () => this.range(r))
    if (readbacks.reduce((all, c) => all + align(c.size, 4), 0) > MAX_MOVED) fail('a submit that reads back more than 1 GiB')
    let encoded = 0
    const scratch: Frame['scratch'] = []
    device.pushErrorScope('validation')
    let failed: string | undefined
    let staging: GPUBuffer | undefined
    let before: GPUBuffer | undefined
    let total = 0
    let ended: Commands['ended'] = []
    try {
      const commands = new Commands(this.shared, {
        scratch,
        log: this.log,
        host: (buffer, offset, length) => {
          const address = sources.get(buffer)
          return address === undefined || offset + length > buffer.size ? undefined : this.memory.bytes(address + offset, length)
        },
      })
      ended = commands.ended
      // What the card holds before the commands, where only what they change is put back.
      const partly = readbacks.filter(c => c.part && c.size > 0)
      const held = partly.reduce((sum, c) => sum + align(c.size, 4), 0)
      if (held > 0) {
        before = this.staging(held)
        let at = 0
        for (const c of partly) { commands.encoder().copyBufferToBuffer(c.buffer.gpu, c.offset, before, at, align(c.size, 4)); at += align(c.size, 4) }
      }
      for (let i = 0; i < lists; i++) {
        const [address, bytes] = r.list(2) as [number, number]
        encoded += bytes
        if (encoded > MAX_COMMANDS || bytes % 4 !== 0) fail('a command buffer of a wrong size')
        if (bytes > 0) commands.run(this.memory.words(address, bytes / 4))
      }
      const queries = this.queries(ended, scratch)
      total = readbacks.reduce((sum, c) => sum + align(c.size, 4), 0) + ended.length * 8
      staging = total > 0 ? this.staging(total) : undefined
      commands.end(encoder => {
        if (staging === undefined) return
        let at = 0
        for (const c of readbacks) {
          if (c.size > 0) encoder.copyBufferToBuffer(c.buffer.gpu, c.offset, staging as GPUBuffer, at, align(c.size, 4))
          at += align(c.size, 4)
        }
        for (const q of queries) {
          encoder.resolveQuerySet(q.set, q.query, 1, q.into, 0)
          encoder.copyBufferToBuffer(q.into, 0, staging as GPUBuffer, at, 8)
          at += 8
        }
      })
    } catch (e) {
      if (!(e instanceof Error) || e instanceof ProtocolError) throw e
      failed = e.message
      staging = undefined
      before = undefined
    }
    const refused = device.popErrorScope()
    for (const b of scratch) b.destroy()
    this.add(serial, refused, failed, staging, before, total, readbacks, ended)
  }

  private queries (ended: Commands['ended'], scratch: Frame['scratch']): { set: GPUQuerySet, query: number, into: GPUBuffer }[] {
    return ended.map(({ pool, query }) => {
      const into = this.shared.device.createBuffer({ size: 8, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC })
      scratch.push(into)
      return { set: pool.set, query, into }
    })
  }

  private staging (size: number): GPUBuffer {
    const i = this.spare.findIndex(b => b.size >= size && b.size <= size * 2)
    if (i >= 0) return this.spare.splice(i, 1)[0] as GPUBuffer
    return this.shared.device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST })
  }

  private keep (buffer: GPUBuffer): void {
    if (this.spare.length < 8) this.spare.push(buffer)
    else buffer.destroy()
  }

  private add (serial: number, refused: Promise<GPUError | null>, failed: string | undefined, staging: GPUBuffer | undefined, before: GPUBuffer | undefined, total: number, readbacks: Range[], ended: { pool: QueryPool, query: number }[]): void {
    if (++this.pending > PENDING) fail(`more than ${PENDING} submits that are not done`)
    const arrived = staging === undefined ? this.shared.device.queue.onSubmittedWorkDone() : staging.mapAsync(GPUMapMode.READ, 0, total)
    const held = before === undefined ? undefined : before.mapAsync(GPUMapMode.READ)
    const done = Promise.all([refused, arrived, held]).then(([error]) => {
      const why = failed ?? error?.message
      if (why !== undefined) {
        this.log(why)
        this.status.lost()
      }
      if (staging === undefined || staging.mapState !== 'mapped') return
      const data = new Uint8Array(staging.getMappedRange(0, total))
      const old = before === undefined || before.mapState !== 'mapped' ? undefined : new Uint8Array(before.getMappedRange())
      let at = 0, was = 0
      for (const c of readbacks) {
        const now = data.subarray(at, at + c.size), into = this.memory.bytes(c.address, c.size)
        if (c.part && c.size > 0) {
          if (old !== undefined) putChanged(into, now, old.subarray(was, was + c.size))
          was += align(c.size, 4)
        } else into.set(now)
        at += align(c.size, 4)
      }
      if (before !== undefined) { before.unmap(); this.keep(before) }
      for (const { pool, query } of ended) {
        const result = this.memory.bytes(pool.results + query * RESULT, RESULT)
        result.set(data.subarray(at, at + 8))
        result.set([1, 0, 0, 0], 8)
        at += 8
      }
      staging.unmap()
      this.keep(staging)
    }, (e: unknown) => {
      this.log(`a submit failed: ${String(e)}`)
      this.status.lost()
    })
    // Submits end in the order they were made.
    this.chain = this.chain.then(async () => {
      await done.catch((e: unknown) => {
        this.log(`a submit failed: ${String(e)}`)
        this.status.lost()
      })
      this.pending--
      this.status.completed(serial)
    })
  }
}

/** Copies into `into` the words of `now` that are not as they were: the program's own writes elsewhere stay. */
export function putChanged (into: Uint8Array, now: Uint8Array, was: Uint8Array): void {
  const words = now.length >>> 2
  const a = new Uint32Array(now.buffer, now.byteOffset, words), b = new Uint32Array(was.buffer, was.byteOffset, words)
  let from = -1
  for (let i = 0; i <= words; i++) {
    const changed = i < words && a[i] !== b[i]
    if (changed && from < 0) from = i * 4
    else if (!changed && from >= 0) { into.set(now.subarray(from, i * 4), from); from = -1 }
  }
  for (let i = words * 4; i < now.length; i++) if (now[i] !== was[i]) into[i] = now[i] as number
}
