// One program's socket to the bus: authentication, then messages with their descriptors.

import type { MemoryView, PassedFile, SentFile, ToHost } from '../../seams.js'
import type { Reads } from '../../reads.js'
import { Auth } from '../wire/auth.js'
import { parseMessage, serialize, SIGNAL, type Message } from '../wire/message.js'
import { WireError } from '../wire/signature.js'
import { validate } from '../wire/values.js'
import { MAX_COPIED, MAX_QUEUED, release } from './files.js'
import type { Peer } from './peer.js'
import type { Rule } from './match.js'
import { MessageStream } from './stream.js'

export interface Receiver {
  message: (from: Connection, message: Message, files: PassedFile[]) => void
  closed: (connection: Connection) => void
}

export class Connection implements Peer {
  unique = ''
  registered = false
  monitor: Rule[] | undefined
  readonly rules: Rule[] = []
  private readonly stream = new MessageStream()
  private files: PassedFile[] = []
  private auth: Auth | undefined
  private gone = false
  /** A message waits for the bytes of a memory file, and those behind it wait with it. */
  private reading = false

  readonly id: number
  readonly pid: number
  private readonly post: (message: ToHost, transfer?: Transferable[]) => void
  private readonly receiver: Receiver
  private readonly report: (line: string) => void
  private readonly reads: Reads
  constructor (
    id: number,
    pid: number,
    guid: string,
    passing: boolean,
    post: (message: ToHost, transfer?: Transferable[]) => void,
    receiver: Receiver,
    report: (line: string) => void,
    reads: Reads
  ) {
    this.id = id
    this.pid = pid
    this.post = post
    this.receiver = receiver
    this.report = report
    this.reads = reads
    this.auth = new Auth(guid, passing)
  }

  get buffered (): number { return this.stream.buffered }
  /** The program's number on the page, 0 where the port was not given one. */
  program = 0
  /** The connections of the same program, this one among them. */
  group: ReadonlySet<Connection> = new Set([this])

  get passesFiles (): boolean { return this.auth === undefined ? this.agreed : this.auth.unixFds }
  private agreed = false

  data (bytes: Uint8Array, files: PassedFile[]): void {
    if (this.gone) { release(files, this.post); return }
    try {
      this.files.push(...files)
      if (this.files.length > MAX_QUEUED) throw new WireError('too many descriptors not named by a message')
      let rest = bytes
      if (this.auth !== undefined) {
        const step = this.auth.feed(bytes)
        if (step.reply !== '') this.send(new TextEncoder().encode(step.reply), [])
        if (!step.done) { this.post({ type: 'taken', connection: this.id, bytes: bytes.length }); return }
        this.agreed = this.auth.unixFds
        this.auth = undefined
        rest = step.rest
      }
      this.stream.push(rest)
      this.pump()
    } catch (error) {
      this.broken(error)
      return
    }
    this.post({ type: 'taken', connection: this.id, bytes: bytes.length })
  }

  /** The protocol has no error for a broken message: the connection ends, the bus goes on. */
  private broken (error: unknown): void {
    this.report(`D-Bus: connection of process ${this.pid} closed: ${error instanceof Error ? error.message : String(error)}`)
    this.end()
  }

  private pump (): void {
    while (!this.gone && !this.reading) {
      const next = this.stream.next()
      if (next === undefined) return
      const message = parseMessage(next)
      // A kind of message of a later protocol is passed over, as the specification says.
      if (message.type <= SIGNAL) this.one(message)
      // Its descriptors are its own: left, they would be taken for the next message's.
      else this.releaseFiles(this.files.splice(0, message.files))
    }
  }

  private one (message: Message): void {
    // The whole body, before anyone is given it: a library that is handed a broken one ends its own connection.
    validate(message.signature, message.body, message.little)
    if (message.files > this.files.length) throw new WireError('a message names more descriptors than came')
    const files = this.files.splice(0, message.files)
    const unmapped = files.flatMap((file) => file.kind === 'memory' && file.views.length === 0 && file.size > 0 ? [file] : [])
    // Past the limit nothing is read: the bus refuses to hand such files on.
    if (unmapped.length === 0 || unmapped.reduce((sum, file) => sum + file.size, 0) > MAX_COPIED) {
      this.receiver.message(this, message, files)
      return
    }
    this.reading = true
    let left = unmapped.length
    const read = new Map<PassedFile, MemoryView[]>()
    for (const file of unmapped) {
      this.reads.view(file.file, 0, file.size, (views) => {
        read.set(file, views)
        if (--left > 0) return
        this.reading = false
        const whole = files.map((f) => f.kind === 'memory' && read.has(f) ? { ...f, views: read.get(f) as MemoryView[] } : f)
        if (this.gone) { release(whole, this.post); return }
        try {
          this.receiver.message(this, message, whole)
          this.pump()
        } catch (error) { this.broken(error) }
      })
    }
  }

  deliver (message: Message, files: readonly SentFile[]): void {
    this.send(serialize(message).slice(), files)
  }

  private send (bytes: Uint8Array, files: readonly SentFile[]): void {
    if (this.gone) return
    const transfer: Transferable[] = [bytes.buffer as ArrayBuffer]
    for (const file of files) transfer.push(file.kind === 'pipe' ? file.port : file.bytes.buffer as ArrayBuffer)
    this.post({ type: 'data', connection: this.id, bytes, files: [...files] }, transfer)
  }

  releaseFiles (files: readonly PassedFile[], kept?: ReadonlySet<PassedFile>): void { release(files, this.post, kept) }

  /** The bus ends the connection. */
  end (): void {
    if (this.gone) return
    this.post({ type: 'close', connection: this.id })
    this.closed()
  }

  /** The program's end is closed. */
  closed (): void {
    if (this.gone) return
    this.gone = true
    release(this.files, this.post)
    this.files = []
    this.receiver.closed(this)
  }
}
