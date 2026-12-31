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
const RESOLVED = 8

interface Asked { pool: QueryPool, queries: Set<number>, size: number, into: GPUBuffer }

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
    let ended: Commands['ended'] = new Map()
    let asked: Asked[] = []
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
      const back = readbacks.reduce((sum, c) => sum + align(c.size, 4), 0)
      total = back + queries.reduce((sum, q) => sum + q.size, 0)
      staging = total > 0 ? this.staging(total) : undefined
      commands.end(encoder => {
        if (staging === undefined) return
        let at = 0
        for (const c of readbacks) {
          if (c.size > 0) encoder.copyBufferToBuffer(c.buffer.gpu, c.offset, staging as GPUBuffer, at, align(c.size, 4))
          at += align(c.size, 4)
        }
        for (const q of queries) {
          encoder.resolveQuerySet(q.pool.set, 0, q.size / 8, q.into, 0)
          encoder.copyBufferToBuffer(q.into, 0, staging as GPUBuffer, at, q.size)
          at += q.size
        }
      })
      asked = queries
    } catch (e) {
      if (!(e instanceof Error) || e instanceof ProtocolError) throw e
      failed = e.message
      staging = undefined
      before = undefined
    }
    const refused = device.popErrorScope()
    for (const b of scratch) b.destroy()
    this.add(serial, refused, failed, staging, before, total, readbacks, failed === undefined ? asked : [])
  }

  /** Each pool's queries up to the last one ended, resolved at once: a submit may end very many. */
  private queries (ended: Commands['ended'], scratch: Frame['scratch']): Asked[] {
    return [...ended].map(([pool, queries]) => {
      const size = (Math.max(...queries) + 1) * RESOLVED
      const into = this.shared.device.createBuffer({ size, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC })
      scratch.push(into)
      return { pool, queries, size, into }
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

  /** A card that was lost ends what waits on it too, and the loss is said where it is heard (index.ts). */
  private failed (e: unknown): void {
    if (!deviceGone(e)) this.log(`a submit failed: ${String(e)}`)
  }

  private add (serial: number, refused: Promise<GPUError | null>, failed: string | undefined, staging: GPUBuffer | undefined, before: GPUBuffer | undefined, total: number, readbacks: Range[], asked: Asked[]): void {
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
      for (const { pool, queries, size } of asked) {
        for (const query of queries) {
          const result = this.memory.bytes(pool.results + query * RESULT, RESULT)
          result.set(data.subarray(at + query * RESOLVED, at + (query + 1) * RESOLVED))
          result.set([1, 0, 0, 0], 8)
        }
        at += size
      }
      staging.unmap()
      this.keep(staging)
    }, (e: unknown) => {
      this.failed(e)
      this.status.lost()
    })
    // Submits end in the order they were made.
    this.chain = this.chain.then(async () => {
      await done.catch((e: unknown) => {
        this.failed(e)
        this.status.lost()
      })
      this.pending--
      this.status.completed(serial)
    })
  }
}

/** Whether a wait ended because its device went: the card was lost, or the program ended or destroyed it with work under way. */
export const deviceGone = (e: unknown): boolean => /Instance dropped|device (is|was) lost|unmapped before mapping|destroyed before mapping/i.test(String(e))

/** Copies into `into` the bytes of `now` that are not as they were: the program's own writes elsewhere stay,
 *  in the very word the card wrote part of too. Read by words, which most of a buffer is equal by. */
export function putChanged (into: Uint8Array, now: Uint8Array, was: Uint8Array): void {
  const words = now.length >>> 2
  const a = new Uint32Array(now.buffer, now.byteOffset, words), b = new Uint32Array(was.buffer, was.byteOffset, words)
  const bytes = (from: number, to: number): void => { for (let i = from; i < to; i++) if (now[i] !== was[i]) into[i] = now[i] as number }
  let from = -1
  for (let i = 0; i <= words; i++) {
    // A word changed in all four bytes goes with its neighbours at once.
    const all = i < words && a[i] !== b[i] && now[i * 4] !== was[i * 4] && now[i * 4 + 1] !== was[i * 4 + 1] && now[i * 4 + 2] !== was[i * 4 + 2] && now[i * 4 + 3] !== was[i * 4 + 3]
    if (all && from < 0) from = i * 4
    else if (!all && from >= 0) { into.set(now.subarray(from, i * 4), from); from = -1 }
    if (!all && i < words && a[i] !== b[i]) bytes(i * 4, i * 4 + 4)
  }
  bytes(words * 4, now.length)
}
