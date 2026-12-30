// The session bus: connections, names, routing and match rules, and the objects the browser serves on it.

import { Reads } from '../../reads.js'
import type { FromHost, PassedFile, SentFile, ToHost } from '../../seams.js'
import { bodyOf, body, ERROR, METHOD_CALL, METHOD_RETURN, NO_REPLY_EXPECTED, SIGNAL, type Message } from '../wire/message.js'
import { marshal, type Value } from '../wire/values.js'
import { Connection } from './connection.js'
import { BUS_NAME, BUS_PATH, driverInterfaces } from './driver.js'
import { DBusError, failed, limitsExceeded, serviceUnknown } from './errors.js'
import { forwardable } from './files.js'
import { argsOf, matches, type Rule } from './match.js'
import { Names } from './names.js'
import { ObjectTree, type Reply } from './object.js'

const MAX_CONNECTIONS = 256
/** One program's share of them, and of the memory for messages that are still arriving. */
export const MAX_OF_PROGRAM = 64
const MAX_BUFFERED = 1 << 26
/** The host gives up on a program that has more than 8 MiB unread: a larger message would close its receiver. */
const MAX_FORWARDED = (8 << 20) - (64 << 10)
const MAX_PENDING = 1024

/** The end of the socket a program's kernel holds (seams.ts, A). A `MessagePort` is one. */
export interface BusPort {
  postMessage: (message: ToHost, transfer: Transferable[]) => void
  onmessage: ((event: { data: FromHost }) => void) | null
}

export interface BusOptions {
  uid?: number
  report?: (line: string) => void
  /** What `Peer.GetMachineId` answers: 32 hex digits. */
  machineId?: string
}

/** An object tree the browser serves under its own unique name. */
export interface Service {
  readonly unique: string
  readonly objects: ObjectTree
  signal: (path: string, iface: string, member: string, signature: string, values: readonly Value[], destination?: string) => void
  /** A call to a program that asks for no reply. */
  call: (destination: string, path: string, iface: string, member: string, signature: string, values: readonly Value[]) => void
}

export class Bus {
  readonly uid: number
  readonly guid = randomHex()
  private readonly report: (line: string) => void
  private readonly machineId: string
  private readonly connections = new Map<string, Connection>()
  private readonly all = new Set<Connection>()
  private readonly services = new Map<string, Service>()
  private readonly monitors = new Set<Connection>()
  private readonly gone = new Set<(unique: string) => void>()
  /** Calls that wait for a reply, by caller and serial: whom it has to come from. */
  private readonly pending = new Map<Connection, Map<number, Connection>>()
  private next = 0
  private serial = 0
  readonly names: Names

  constructor (options: BusOptions = {}) {
    this.uid = options.uid ?? 1000
    this.report = options.report ?? ((line) => console.warn(line))
    this.machineId = options.machineId ?? this.guid
    this.names = new Names((name, was, is) => this.ownerChanged(name, was, is))
    const driver = this.addService([], BUS_NAME)
    const view = {
      uid: this.uid,
      guid: this.guid,
      names: this.names,
      connection: (unique: string) => this.connections.get(unique),
      allNames: () => [...this.services.keys(), ...this.connections.keys(), ...this.names.list()],
      ownerOf: (name: string) => this.ownerOf(name),
      becomeMonitor: (connection: Connection, rules: Rule[]) => this.becomeMonitor(connection, rules)
    }
    const interfaces = driverInterfaces(view)
    driver.objects.add(BUS_PATH, ...interfaces)
    // Monitoring is on the bus's own object only.
    driver.objects.fallback = interfaces.slice(0, 1)
  }

  /** An object tree that owns `names`. */
  addService (names: readonly string[], unique = `:1.${this.next++}`): Service {
    const service: Service = {
      unique,
      objects: new ObjectTree(this.machineId),
      signal: (path, iface, member, signature, values, destination) => {
        const message: Message = { type: SIGNAL, flags: NO_REPLY_EXPECTED, serial: ++this.serial, path, interface: iface, member, sender: unique, files: 0, ...body(signature, values), ...(destination === undefined ? {} : { destination }) }
        this.publish(message, [])
      },
      call: (destination, path, iface, member, signature, values) => {
        this.publish({ type: METHOD_CALL, flags: NO_REPLY_EXPECTED, serial: ++this.serial, path, interface: iface, member, sender: unique, destination, files: 0, ...body(signature, values) }, [])
      }
    }
    this.services.set(unique, service)
    for (const name of names) this.names.request(name, unique, 0)
    return service
  }

  /** Told when a connection is gone, so that what it asked for can be given up. */
  onGone (listener: (unique: string) => void): void { this.gone.add(listener) }

  /**
   * Serves the connections that arrive on `port`; `passing`: whether descriptors can cross it. Answers the end of them,
   * for when the program that holds the port is gone and says no more.
   */
  serve (port: BusPort, passing = true, program = 0): () => void {
    const open = new Map<number, Connection>()
    const group = new Set<Connection>()
    const reads = new Reads((message) => port.postMessage(message, []))
    port.onmessage = ({ data }) => {
      if (data.type === 'bytes') reads.take(data)
      else if (data.type === 'open') {
        if (this.all.size >= MAX_CONNECTIONS || open.size >= MAX_OF_PROGRAM) { port.postMessage({ type: 'close', connection: data.connection }, []); return }
        const connection = new Connection(data.connection, data.pid, this.guid, passing, (message, transfer) => port.postMessage(message, transfer ?? []), {
          message: (from, message, files) => this.route(from, message, files),
          closed: (from) => { open.delete(from.id); group.delete(from); this.drop(from) }
        }, this.report, reads)
        connection.group = group
        connection.program = program
        group.add(connection)
        open.set(data.connection, connection)
        this.all.add(connection)
      } else if (data.type === 'data') {
        const connection = open.get(data.connection)
        connection?.data(data.bytes, data.files)
        let buffered = 0
        for (const one of group) buffered += one.buffered
        if (buffered > MAX_BUFFERED) {
          this.report('D-Bus: a connection is closed: its program has too much on the way')
          connection?.end()
        }
      }
      else if (data.type === 'close') open.get(data.connection)?.closed()
      // A memory file's views are read when the message that names it is routed; later changes are of no concern.
    }
    return () => { for (const connection of [...open.values()]) connection.closed() }
  }

  /** The number of the program that owns this unique name, 0 for none. */
  programOf (unique: string): number { return this.connections.get(unique)?.program ?? 0 }

  private hello (connection: Connection, serial: number): void {
    connection.unique = `:1.${this.next++}`
    connection.registered = true
    this.connections.set(connection.unique, connection)
    this.answer(connection, serial, BUS_NAME, { signature: 's', values: [connection.unique] })
    this.nameSignal('NameAcquired', connection.unique, connection.unique)
    this.ownerChanged(connection.unique, '', connection.unique, false)
  }

  ownerOf (name: string): string | undefined {
    if (name === BUS_NAME || this.services.has(name) || this.connections.has(name)) return name
    return this.names.owner(name)
  }

  private becomeMonitor (connection: Connection, rules: Rule[]): void {
    // The reply goes first: from then on the connection only listens.
    queueMicrotask(() => {
      // Gone since it asked: listed now, nothing would ever take it off the list.
      if (!this.all.has(connection)) return
      this.names.drop(connection.unique)
      this.nameSignal('NameLost', connection.unique, connection.unique)
      // It has no name from here on, and nothing is addressed to it.
      this.connections.delete(connection.unique)
      this.ownerChanged(connection.unique, connection.unique, '', false)
      connection.rules.length = 0
      connection.monitor = rules
      this.monitors.add(connection)
      this.unanswered(connection)
    })
  }

  private nameSignal (member: 'NameAcquired' | 'NameLost', name: string, to: string): void {
    this.services.get(BUS_NAME)?.signal(BUS_PATH, BUS_NAME, member, 's', [name], to)
  }

  private ownerChanged (name: string, was: string, is: string, own = true): void {
    if (own && was !== '' && this.connections.has(was)) this.nameSignal('NameLost', name, was)
    this.services.get(BUS_NAME)?.signal(BUS_PATH, BUS_NAME, 'NameOwnerChanged', 'sss', [name, was, is])
    if (own && is !== '' && this.connections.has(is)) this.nameSignal('NameAcquired', name, is)
  }

  private drop (connection: Connection): void {
    this.all.delete(connection)
    this.monitors.delete(connection)
    this.pending.delete(connection)
    if (!this.connections.has(connection.unique)) return
    this.names.drop(connection.unique)
    this.connections.delete(connection.unique)
    this.ownerChanged(connection.unique, connection.unique, '', false)
    this.unanswered(connection)
    for (const listener of this.gone) listener(connection.unique)
  }

  /** Nobody is left to answer the calls that wait for this connection. */
  private unanswered (connection: Connection): void {
    for (const [caller, calls] of this.pending) {
      for (const [serial, callee] of calls) {
        if (callee !== connection) continue
        calls.delete(serial)
        this.error(caller, serial, new DBusError('NoReply', 'Message recipient disconnected from message bus without replying'))
      }
    }
  }

  private watch (seen: Message): void {
    // A monitor is given no descriptor, so it is not told of any: its library would end the connection.
    const message = seen.files === 0 ? seen : { ...seen, files: 0 }
    for (const monitor of this.monitors) {
      const args = argsOf(message)
      if (monitor.monitor?.length === 0 || monitor.monitor?.some((rule) => matches(rule, message, args, (name) => this.ownerOf(name)))) monitor.deliver(message, [])
    }
  }

  /** A message of the bus's own, or a signal: to its destination, or to whoever asked for it. */
  private publish (message: Message, files: readonly SentFile[], seen = true): void {
    if (seen) this.watch(message)
    if (message.destination !== undefined) {
      const owner = this.ownerOf(message.destination)
      if (owner !== undefined) this.connections.get(owner)?.deliver(message, files)
      return
    }
    const args = argsOf(message)
    for (const connection of this.connections.values()) {
      if (connection.monitor === undefined && connection.rules.some((rule) => matches(rule, message, args, (name) => this.ownerOf(name)))) connection.deliver(message, files)
    }
  }

  private answer (to: Connection, serial: number, sender: string, reply: Reply): void {
    const message: Message = { type: METHOD_RETURN, flags: NO_REPLY_EXPECTED, serial: ++this.serial, replySerial: serial, sender, destination: to.unique, files: 0, signature: reply.signature, body: marshal(reply.signature, reply.values), little: true }
    this.watch(message)
    to.deliver(message, [])
  }

  private error (to: Connection, serial: number, error: DBusError, sender = BUS_NAME): void {
    const message: Message = { type: ERROR, flags: NO_REPLY_EXPECTED, serial: ++this.serial, replySerial: serial, errorName: error.errorName, sender, destination: to.unique, files: 0, ...body('s', [error.message]) }
    this.watch(message)
    to.deliver(message, [])
  }

  private route (from: Connection, message: Message, files: PassedFile[]): void {
    const call = message.type === METHOD_CALL
    const answered = call && (message.flags & NO_REPLY_EXPECTED) === 0
    if (!from.registered) {
      from.releaseFiles(files)
      if (call && message.destination === BUS_NAME && message.member === 'Hello') { this.hello(from, message.serial); return }
      this.report(`D-Bus: connection of process ${from.pid} closed: it sent a message before Hello`)
      from.end()
      return
    }
    if (from.monitor !== undefined) {
      from.releaseFiles(files)
      from.end()
      return
    }
    message.sender = from.unique
    // What only the bus reads may be as large as a message can be; what goes to another program may not.
    const owner = message.destination === undefined ? undefined : this.ownerOf(message.destination)
    const mine = (call && message.destination === undefined) || (owner !== undefined && this.services.has(owner))
    if (!mine && message.body.length > MAX_FORWARDED) {
      from.releaseFiles(files)
      if (answered) this.error(from, message.serial, limitsExceeded('the message is too large to hand on'))
      return
    }
    this.watch(message)
    const destination = message.destination ?? (call ? BUS_NAME : undefined)
    let kept: ReadonlySet<PassedFile> | undefined
    try {
      if (destination === undefined) {
        // A signal to everybody. Its descriptors could go to one only.
        if (message.type === SIGNAL && files.length === 0) this.publish(message, [], false)
        return
      }
      const owner = this.ownerOf(destination)
      const service = owner === undefined ? undefined : this.services.get(owner)
      if (service !== undefined) {
        if (call) { this.invoke(from, message, service, files, answered); files = [] }
        return
      }
      const to = owner === undefined ? undefined : this.connections.get(owner)
      if (to === undefined) {
        if (answered) this.error(from, message.serial, serviceUnknown(destination))
        return
      }
      if (message.type === METHOD_RETURN || message.type === ERROR) {
        const calls = this.pending.get(to)
        // Only an answer that was asked for, from whom it was asked of.
        if (calls?.get(message.replySerial as number) !== from) return
        calls.delete(message.replySerial as number)
      } else if (answered) {
        let calls = this.pending.get(from)
        if (calls === undefined) this.pending.set(from, calls = new Map())
        if (calls.size >= MAX_PENDING) throw limitsExceeded('too many calls wait for their reply')
        calls.set(message.serial, to)
      }
      if (files.length > 0 && !to.passesFiles) throw failed('the receiver does not take descriptors')
      const sent = forwardable(files)
      kept = new Set(files)
      to.deliver(message, sent)
    } catch (error) {
      if (!answered) return
      this.pending.get(from)?.delete(message.serial)
      this.error(from, message.serial, error instanceof DBusError ? error : failed((error as Error).message))
    } finally {
      from.releaseFiles(files, kept)
    }
  }

  private invoke (from: Connection, message: Message, service: Service, files: PassedFile[], answered: boolean): void {
    const done = (): void => from.releaseFiles(files)
    const fail = (error: unknown): void => {
      const known = error instanceof DBusError ? error : failed(error instanceof Error ? error.message : String(error))
      if (!(error instanceof DBusError)) this.report(`D-Bus: ${message.interface ?? ''}.${message.member} failed: ${known.message}`)
      if (answered) this.error(from, message.serial, known, service.unique)
      done()
    }
    const succeed = (reply: Reply): void => {
      if (answered) this.answer(from, message.serial, service.unique, reply)
      done()
    }
    try {
      // Arguments too many to be read as values end the connection, as a broken message does.
      if (message.signature !== '') bodyOf(message)
    } catch (error) {
      done()
      this.report(`D-Bus: connection of process ${from.pid} closed: ${(error as Error).message}`)
      from.end()
      return
    }
    try {
      const reply = service.objects.dispatch(message, from.unique, files)
      if (reply instanceof Promise) reply.then(succeed, fail)
      else succeed(reply)
    } catch (error) {
      fail(error)
    }
  }
}

function randomHex (): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
}
