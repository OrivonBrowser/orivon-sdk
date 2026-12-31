// A program's side of the wire for unit tests: requests by name, events decoded by the object's table.
import type { FromHost, PassedFile, ToHost } from '../../src/seams.js'
import { Server, type Port } from '../../src/display/wire/index.js'
import type { Options } from '../../src/display/wire/types.js'
import * as core from '../../src/display/wire/gen/core.js'
import * as input from '../../src/display/wire/gen/input.js'
import * as shell from '../../src/display/wire/gen/shell.js'
import * as surface from '../../src/display/wire/gen/surface.js'
import type { Interface } from '../../src/display/wire/object.js'
import { Reader } from '../../src/display/wire/marshal.js'
import { StandInRenderer } from './renderer.js'

const tables = new Map(Object.values({ ...core, ...input, ...shell, ...surface }).flatMap(t => typeof t === 'object' && 'requests' in t ? [[t.name, t as Interface] as const] : []))

export interface Event { id: number, name: string, args: unknown[] }
export type Arg = number | string | null | Uint8Array | { file: PassedFile } | { new: Interface }

export class Program {
  readonly events: Event[] = []
  readonly sent: ToHost[] = []
  private readonly objects = new Map<number, Interface>([[1, core.wlDisplay]])
  private next = 2
  private readonly port: Port
  private queue: number[] = []
  private files: PassedFile[] = []
  /** The server closed its end of the socket. */
  closed = false

  /** Whether the server still listens. */
  heard (): boolean { return this.port.onmessage !== null }

  readonly server: Server
  constructor (server: Server, program = 1) {
    this.server = server
    this.port = { onmessage: null, postMessage: message => { this.receive(message as ToHost) }, close: () => { this.closed = true } }
    server.connect(this.port, program)
    this.host({ type: 'open', connection: 1, pid: 100 })
  }

  host (message: FromHost): void { this.port.onmessage?.({ data: message } as MessageEvent) }

  private receive (message: ToHost): void {
    this.sent.push(message)
    if (message.type !== 'data') return
    const bytes = message.bytes
    const view = new DataView(bytes.buffer, bytes.byteOffset)
    for (let at = 0; at < bytes.byteLength;) {
      const id = view.getUint32(at, true), word = view.getUint32(at + 4, true)
      const iface = this.objects.get(id)
      const event = iface?.events[word & 0xffff]
      if (event === undefined) throw new Error(`an event ${word & 0xffff} for object ${id}`)
      const reader = new Reader(bytes.slice(at + 8, at + (word >>> 16)))
      const args: unknown[] = []
      let typed = 0
      for (const letter of event[1].replaceAll('?', '')) {
        if (letter === 'i') args.push(reader.int())
        else if (letter === 'u' || letter === 'o') args.push(reader.uint())
        else if (letter === 'f') args.push(reader.fixed())
        else if (letter === 's') args.push(reader.string())
        else if (letter === 'a') args.push(reader.array())
        else if (letter === 'h') args.push(message.files.shift())
        else {
          const made = reader.uint()
          this.objects.set(made, tables.get(event[2][typed++] ?? '') as Interface)
          args.push(made)
        }
      }
      this.events.push({ id, name: event[0], args })
      at += word >>> 16
    }
  }

  /** Queues one request; returns the id of the object it makes. `send` delivers the queue. */
  request (id: number, name: string, ...args: Arg[]): number {
    const iface = this.objects.get(id) as Interface
    const opcode = iface.requests.findIndex(r => r[0] === name)
    if (opcode < 0) throw new Error(`${iface.name} has no ${name}`)
    const words: number[] = []
    let made = 0
    const block = (data: Uint8Array, length: number): void => {
      words.push(length)
      const padded = new Uint8Array((data.length + 3) & ~3)
      padded.set(data)
      words.push(...new Uint32Array(padded.buffer))
    }
    const letters = iface.requests[opcode]?.[1].replaceAll('?', '') ?? ''
    args.forEach((arg, at) => {
      const letter = letters[at]
      if (typeof arg === 'object' && arg !== null && 'new' in arg) {
        made = this.next++
        this.objects.set(made, arg.new)
        words.push(made)
      } else if (typeof arg === 'object' && arg !== null && 'file' in arg) this.files.push(arg.file)
      else if (typeof arg === 'string') { const data = new TextEncoder().encode(arg + '\0'); block(data, data.length) }
      else if (arg instanceof Uint8Array) block(arg, arg.length)
      else words.push(letter === 'f' ? Math.round((arg ?? 0) * 256) : arg ?? 0)
    })
    const size = 8 + words.length * 4
    this.queue.push(id, size * 65536 + opcode, ...words.map(w => w >>> 0))
    return made
  }

  /** Takes the queued requests as bytes, to send them in parts. */
  take (): Uint8Array {
    const bytes = new Uint8Array(new Uint32Array(this.queue).buffer)
    this.queue = []
    return bytes
  }

  send (): void {
    const bytes = this.take()
    this.host({ type: 'data', connection: 1, bytes, files: this.files.splice(0) })
  }

  /** Takes `id` for an object of this program, whether the server made it or not. */
  objectAt (id: number, iface: Interface): void { this.objects.set(id, iface) }

  /** Lets the server's microtasks run. */
  async settle (): Promise<void> { this.send(); await new Promise(resolve => setTimeout(resolve, 0)) }

  of (name: string): Event[] { return this.events.filter(e => e.name === name) }

  /** The registry's globals bound by name. */
  async bind (names: readonly string[]): Promise<Record<string, number>> {
    const registry = this.request(1, 'get_registry', { new: core.wlRegistry })
    await this.settle()
    const out: Record<string, number> = {}
    for (const name of names) {
      const found = this.of('global').find(e => e.args[1] === name)
      if (found === undefined) throw new Error(`no global ${name}`)
      const table = tables.get(name) as Interface
      const id = this.next++
      this.objects.set(id, table)
      const text = new TextEncoder().encode(name + '\0')
      const padded = new Uint8Array((text.length + 3) & ~3)
      padded.set(text)
      const words = [found.args[0] as number, text.length, ...new Uint32Array(padded.buffer), found.args[2] as number, id]
      this.queue.push(registry, (8 + words.length * 4) * 65536, ...words)
      out[name] = id
    }
    await this.settle()
    return out
  }
}

export function start (options: Partial<Options> = {}): { server: Server, renderer: StandInRenderer, faults: string[] } {
  const renderer = new StandInRenderer(null)
  const faults: string[] = []
  const server = new Server({ renderer, report: text => { faults.push(text) }, ...options })
  server.resize(800, 600, 1)
  return { server, renderer, faults }
}

export const memoryFile = (file: number, size: number): { file: PassedFile } => {
  const memory = new WebAssembly.Memory({ initial: Math.ceil(size / 65536), maximum: Math.ceil(size / 65536), shared: true })
  return { file: { file, kind: 'memory', size, views: [{ memory, address: 0, offset: 0, length: size }] } }
}
