// One connection: its bytes and files, its object table and the dispatch of its requests.
import type { FromHost, PassedFile, SentFile, ToHost, MemoryView } from '../../seams.js'
import type { Reads } from '../../reads.js'
import { Budget, Pixels } from './limits.js'
import { wlDisplay, wlDisplaySend } from './gen/core.js'
import { Malformed, MAX_MESSAGE, Reader, encode } from './marshal.js'
import { type Interface, type Message, ProtocolError, Resource } from './object.js'

const SERVER_IDS = 0xff000000
const MAX_PENDING = 1 << 20
const MAX_FILES = 64

/** The socket of one program family, shared by its connections. */
export interface Link {
  postMessage: (message: ToHost, transfer: MessagePort[]) => void
  /** The memory files passed over it, by the host's number. */
  memory: Map<number, MemoryFile>
  /** What the program holds, over all its connections. */
  budget: Budget
  pixels: Pixels
  reads: Reads
}

/** A memory file a program passed, kept until the server releases it. */
export class MemoryFile {
  private holds = 0
  private readonly link: Link
  readonly file: number
  size: number
  views: MemoryView[]
  constructor (link: Link, file: number, size: number, views: MemoryView[]) {
    this.link = link
    this.file = file
    this.size = size
    this.views = views
  }
  hold (): void { this.holds++ }
  release (): void {
    if (--this.holds > 0 || !this.link.memory.delete(this.file)) return
    this.link.postMessage({ type: 'release', file: this.file }, [])
  }
}

export class Client {
  private readonly objects = new Map<number, Resource>()
  private nextServerId = SERVER_IDS
  private pending = new Uint8Array(0)
  /** What arrived and is not yet part of `pending`: joined once, when it is read. */
  private chunks: Uint8Array[] = []
  private chunked = 0
  private readonly files: PassedFile[] = []
  private out: Uint8Array[] = []
  private outFiles: SentFile[] = []
  private flushing = false
  private unacked = 0
  private waiting = false
  closed = false
  readonly display: Resource
  private readonly ends: (() => void)[] = []

  readonly connection: number
  readonly pid: number
  private readonly link: Link
  readonly report: (text: string) => void
  constructor (connection: number, pid: number, link: Link, report: (text: string) => void) {
    this.connection = connection
    this.pid = pid
    this.link = link
    this.report = report
    this.display = new Resource(this, 1, wlDisplay, 1)
    this.objects.set(1, this.display)
  }

  onClose (run: () => void): void { this.ends.push(run) }

  receive (message: FromHost): void {
    if (this.closed) return
    if (message.type === 'close') {
      this.close(false)
    } else if (message.type === 'data') {
      this.files.push(...message.files)
      if (this.pending.byteLength + this.chunked + message.bytes.byteLength > MAX_PENDING || this.files.length > MAX_FILES) {
        this.fail(new ProtocolError(1, 2, 'too much is waiting to be read'))
        return
      }
      this.chunks.push(message.bytes)
      this.chunked += message.bytes.byteLength
      this.unacked += message.bytes.byteLength
      this.process()
    }
  }

  /** Holds further requests until the returned function is called, so that their order is kept. */
  wait (): () => void {
    this.waiting = true
    return () => {
      if (!this.waiting) return
      this.waiting = false
      this.process()
    }
  }

  private join (): void {
    if (this.chunks.length === 0) return
    const joined = new Uint8Array(this.pending.byteLength + this.chunked)
    joined.set(this.pending)
    let at = this.pending.byteLength
    for (const chunk of this.chunks) { joined.set(chunk, at); at += chunk.byteLength }
    this.pending = joined
    this.chunks = []
    this.chunked = 0
  }

  private process (): void {
    if (this.waiting) return
    this.join()
    let at = 0
    const view = new DataView(this.pending.buffer, this.pending.byteOffset)
    try {
      while (!this.closed && !this.waiting && this.pending.byteLength - at >= 8) {
        const word = view.getUint32(at + 4, true)
        const size = word >>> 16
        if (size < 8 || size % 4 !== 0 || size > MAX_MESSAGE) throw new ProtocolError(1, 1, `a message of ${size} bytes`)
        if (this.pending.byteLength - at < size) break
        this.dispatch(view.getUint32(at, true), word & 0xffff, this.pending.subarray(at + 8, at + size))
        at += size
      }
    } catch (error) {
      this.fail(error)
    }
    if (this.closed) return
    this.pending = this.pending.slice(at)
    if (!this.waiting && this.unacked > this.pending.byteLength) {
      this.link.postMessage({ type: 'taken', connection: this.connection, bytes: this.unacked - this.pending.byteLength }, [])
      this.unacked = this.pending.byteLength
    }
  }

  private dispatch (id: number, opcode: number, body: Uint8Array): void {
    const target = this.objects.get(id)
    if (target === undefined) throw new ProtocolError(1, 0, `invalid object ${id}`)
    const message = target.iface.requests[opcode]
    const name = `${target.iface.name}@${id}`
    if (message === undefined || message[3] > target.version) throw new ProtocolError(1, 1, `invalid method ${opcode}, object ${name}`)
    const args = this.arguments(target, message, body)
    const handler = target.handler(message[0].replace(/_(\w)/g, (_, c: string) => c.toUpperCase()))
    if (handler === undefined) throw new ProtocolError(id, 3, `${name}.${message[0]} is not implemented`)
    try {
      handler(...args)
    } catch (error) {
      message[1].replaceAll('?', '').split('').forEach((letter, at) => { if (letter === 'h') this.discard(args[at] as PassedFile) })
      throw error
    }
    if (message[4]) target.destroy()
  }

  private arguments (target: Resource, message: Message, body: Uint8Array): unknown[] {
    const reader = new Reader(body)
    const args: unknown[] = []
    let typed = 0
    let nullable = false
    const bad = (what: string): ProtocolError => new ProtocolError(1, 1, `${target.iface.name}@${target.id}.${message[0]}: ${what}`)
    for (const letter of message[1]) {
      if (letter === '?') { nullable = true; continue }
      if (letter === 'i') args.push(reader.int())
      else if (letter === 'u') args.push(reader.uint())
      else if (letter === 'f') args.push(reader.fixed())
      else if (letter === 'a') args.push(reader.array())
      else if (letter === 's') {
        const value = reader.string()
        if (value === null && !nullable) throw bad('a string is missing')
        args.push(value)
      } else if (letter === 'h') {
        const file = this.files.shift()
        if (file === undefined) throw bad('a file descriptor is missing')
        args.push(file)
      } else if (letter === 'o') {
        const wanted = message[2][typed++] ?? ''
        const id = reader.uint()
        const found = id === 0 ? null : this.objects.get(id)
        // libwayland refuses an argument as a broken request (invalid_method); invalid_object is for the object asked.
        if (found === undefined || (found === null && !nullable)) throw bad(`invalid object ${id}`)
        if (found !== null && wanted !== '' && found.iface.name !== wanted) throw bad(`object ${id} is not a ${wanted}`)
        args.push(found)
      } else if (letter === 'n') {
        const wanted = message[2][typed++] ?? ''
        const table = interfaces.get(wanted)
        if (table === undefined) throw bad(`no table of ${wanted}`)
        args.push(this.create(reader.uint(), table, Math.min(target.version, table.version)))
      }
      nullable = false
    }
    reader.end()
    return args
  }

  /** A new object under an id the program chose. */
  create (id: number, iface: Interface, version: number): Resource {
    if (id < 2 || id >= SERVER_IDS || this.objects.has(id)) throw new ProtocolError(1, 1, `invalid new id ${id}`)
    if (!this.link.budget.take(iface.name)) throw new ProtocolError(1, 2, `too many objects of ${iface.name}`)
    const resource = new Resource(this, id, iface, version)
    this.objects.set(id, resource)
    return resource
  }

  /** A new object the server announces, such as a data offer. */
  createServer (iface: Interface, version: number): Resource {
    const resource = new Resource(this, this.nextServerId++, iface, version)
    // This is often reached from the person's input, so it ends the connection and throws nothing.
    if (!this.link.budget.take(iface.name)) this.fail(new ProtocolError(1, 2, `too many objects of ${iface.name}`))
    else this.objects.set(resource.id, resource)
    return resource
  }

  forget (resource: Resource): void {
    if (this.objects.get(resource.id) !== resource) return
    this.objects.delete(resource.id)
    if (resource.id !== 1) this.link.budget.give(resource.iface.name)
    if (!this.closed && resource.id < SERVER_IDS) wlDisplaySend.deleteId(this.display, resource.id)
  }

  get budget (): Budget { return this.link.budget }
  get pixels (): Pixels { return this.link.pixels }
  get reads (): Reads { return this.link.reads }

  /** Gives back a descriptor that nothing took. */
  discard (file: PassedFile): void {
    if (file.kind === 'pipe') {
      // Our end writes where the program passed the write end, and reads where it passed the read end.
      file.port.postMessage(file.end === 'write' ? null : false)
      file.port.close()
    } else if (file.kind === 'memory' && !this.link.memory.has(file.file)) this.link.postMessage({ type: 'release', file: file.file }, [])
  }

  memoryFile (file: PassedFile): MemoryFile | undefined {
    if (file.kind !== 'memory') return undefined
    const found = this.link.memory.get(file.file) ?? new MemoryFile(this.link, file.file, file.size, file.views)
    this.link.memory.set(file.file, found)
    return found
  }

  post (target: Resource, opcode: number, message: Message, args: readonly unknown[]): void {
    if (this.closed) return
    const { bytes, fds } = encode(target.id, opcode, message, args)
    // An event with a file starts a send of its own, so the file arrives with the bytes it belongs to.
    if (fds.length > 0) this.flush()
    this.out.push(bytes)
    this.outFiles.push(...fds as SentFile[])
    if (fds.length > 0) this.flush()
    else if (!this.flushing) {
      this.flushing = true
      queueMicrotask(() => { this.flush() })
    }
  }

  flush (): void {
    this.flushing = false
    if (this.out.length === 0 || this.closed) return
    const bytes = new Uint8Array(this.out.reduce((sum, part) => sum + part.byteLength, 0))
    let at = 0
    for (const part of this.out) { bytes.set(part, at); at += part.byteLength }
    const files = this.outFiles
    this.out = []
    this.outFiles = []
    this.link.postMessage({ type: 'data', connection: this.connection, bytes, files }, files.flatMap(f => f.kind === 'pipe' ? [f.port] : []))
  }

  fail (error: unknown): void {
    if (this.closed) return
    const known = error instanceof ProtocolError ? error : new ProtocolError(1, error instanceof Malformed ? 1 : 3, error instanceof Error ? error.message : String(error))
    this.report(`a program's connection ends: ${known.message}`)
    // The object id of the error is written by hand: the object may be one that does not exist.
    wlDisplaySend.error(this.display, { id: known.object } as Resource, known.code, known.message)
    this.flush()
    this.close(true)
  }

  close (tell: boolean): void {
    if (this.closed) return
    this.flush()
    this.closed = true
    for (const resource of [...this.objects.values()].reverse()) resource.destroy()
    for (const file of this.files.splice(0)) this.discard(file)
    this.chunks = []
    for (const end of this.ends.splice(0)) end()
    if (tell) this.link.postMessage({ type: 'close', connection: this.connection }, [])
  }
}

/** Every interface the server can create from a new_id, by name. Filled at start. */
export const interfaces = new Map<string, Interface>()
