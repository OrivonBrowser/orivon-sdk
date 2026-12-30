// A program's end of the socket, for the tests: it speaks to the bus as a kernel does, over a port in memory.

import type { FromHost, PassedFile, ToHost } from '../../src/seams.js'
import type { Bus, BusPort } from '../../src/session/bus/bus.js'
import { MessageStream } from '../../src/session/bus/stream.js'
import { body, bodyOf, METHOD_CALL, METHOD_RETURN, parseMessage, serialize, type Message } from '../../src/session/wire/message.js'
import type { Value } from '../../src/session/wire/values.js'

let nextConnection = 0

export class Client {
  readonly received: Message[] = []
  readonly sent: ToHost[] = []
  readonly id = ++nextConnection
  closed = false
  private readonly others = new Map<number, Client>()
  unique = ''
  private serial = 0
  private readonly stream = new MessageStream()
  private authenticated = false
  private text = ''
  private readonly waiting: (() => void)[] = []
  private readonly port: BusPort
  readonly end: () => void

  constructor (bus: Bus, program = 0) {
    this.port = {
      onmessage: null,
      postMessage: (message) => { this.take(message) }
    }
    this.end = bus.serve(this.port, true, program)
    this.tell({ type: 'open', connection: this.id, pid: 100 + this.id })
  }

  /** A second connection of the same program: over the same port, as a forked child's is. Its answers are not read. */
  another (): Client {
    const other = Object.create(Client.prototype) as Client
    const id = ++nextConnection
    Object.assign(other, { id, closed: false, sent: [], port: this.port, others: this.others })
    this.others.set(id, other)
    other.tell({ type: 'open', connection: id, pid: 100 + id })
    return other
  }

  tell (data: FromHost): void { this.port.onmessage?.({ data }) }
  write (bytes: Uint8Array | string, files: PassedFile[] = []): void {
    this.tell({ type: 'data', connection: this.id, bytes: typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes, files })
  }

  private take (message: ToHost): void {
    const other = 'connection' in message ? this.others.get(message.connection) : undefined
    if (other !== undefined) { if (message.type === 'close') other.closed = true; return }
    this.sent.push(message)
    if (message.type === 'close') this.closed = true
    if (message.type !== 'data') return
    if (!this.authenticated) {
      this.text += new TextDecoder().decode(message.bytes)
      this.authenticated = this.text.includes('AGREE_UNIX_FD')
    } else {
      this.stream.push(message.bytes)
      for (let next = this.stream.next(); next !== undefined; next = this.stream.next()) this.received.push(parseMessage(next))
    }
    for (const done of this.waiting.splice(0)) done()
  }

  async hello (): Promise<this> {
    this.write('\0AUTH EXTERNAL 31303030\r\nNEGOTIATE_UNIX_FD\r\nBEGIN\r\n')
    this.unique = (await this.call('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus', 'Hello'))[0] as string
    return this
  }

  send (message: Partial<Message> & { type: number }, signature = '', values: readonly Value[] = [], files: PassedFile[] = []): number {
    const serial = ++this.serial
    this.write(serialize({ flags: 0, serial, files: files.length, ...message, ...body(signature, values) }), files)
    return serial
  }

  async until<T> (find: () => T | undefined): Promise<T> {
    const limit = Date.now() + 2000
    for (;;) {
      const found = find()
      if (found !== undefined) return found
      if (Date.now() > limit) throw new Error(`nothing came; received: ${this.received.map((m) => m.member ?? m.errorName ?? `reply ${m.replySerial}`).join(', ')}`)
      await new Promise<void>((resolve) => { this.waiting.push(resolve); setTimeout(resolve, 50) })
    }
  }

  async reply (serial: number): Promise<Message> {
    return await this.until(() => this.received.find((m) => m.replySerial === serial))
  }

  /** Calls and answers the values of the reply, or throws the error's name. */
  async call (destination: string, path: string, iface: string, member: string, signature = '', values: readonly Value[] = [], files: PassedFile[] = []): Promise<Value[]> {
    const serial = this.send({ type: METHOD_CALL, destination, path, interface: iface, member }, signature, values, files)
    const answer = await this.reply(serial)
    if (answer.type !== METHOD_RETURN) throw new Error(answer.errorName)
    return bodyOf(answer)
  }

  async signal (member: string): Promise<Value[]> {
    const found = await this.until(() => this.received.find((m) => m.type === 4 && m.member === member))
    this.received.splice(this.received.indexOf(found), 1)
    return bodyOf(found)
  }
}
