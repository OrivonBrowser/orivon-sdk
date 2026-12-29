// A protocol object as the server holds it, and the shape of the generated message tables.
import type { Client } from './client.js'

/** name, signature (libwayland's letters), the interface of each o and n, since which version, destructor. */
export type Message = readonly [string, string, readonly string[], number, boolean]
export interface Interface { readonly name: string, readonly version: number, readonly requests: readonly Message[], readonly events: readonly Message[] }

/** A protocol error: it ends the connection that caused it, never the display. */
export class ProtocolError extends Error {
  readonly object: number
  readonly code: number
  constructor (object: number, code: number, message: string) {
    super(message)
    this.object = object
    this.code = code
  }
}

export class Resource {
  /** What the server keeps for this object. Read it with `dataOf`. */
  data: unknown
  alive = true
  private handlers: object | undefined
  private readonly ends: (() => void)[] = []

  readonly client: Client
  readonly id: number
  readonly iface: Interface
  readonly version: number
  constructor (client: Client, id: number, iface: Interface, version: number) {
    this.client = client
    this.id = id
    this.iface = iface
    this.version = version
  }

  /** `handlers` is one of the generated `...Requests` types. */
  implement<T extends object> (handlers: T, data?: unknown): this {
    this.handlers = handlers
    this.data = data
    return this
  }

  handler (name: string): ((...args: unknown[]) => void) | undefined {
    const found: unknown = this.handlers === undefined ? undefined : Reflect.get(this.handlers, name)
    return typeof found === 'function' ? found as (...args: unknown[]) => void : undefined
  }

  onDestroy (run: () => void): void { this.ends.push(run) }

  send (opcode: number, ...args: unknown[]): void {
    const event = this.iface.events[opcode]
    if (!this.alive || event === undefined || event[3] > this.version) return
    this.client.post(this, opcode, event, args)
    if (event[4]) this.destroy()
  }

  error (code: number, message: string): ProtocolError {
    return new ProtocolError(this.id, code, `${this.iface.name}@${this.id}: ${message}`)
  }

  destroy (): void {
    if (!this.alive) return
    this.alive = false
    for (const end of this.ends.splice(0)) end()
    this.client.forget(this)
  }
}

/** The server's object behind `resource`, or a protocol error of the display when it is not a `kind`. */
export function dataOf<T> (resource: Resource, kind: abstract new (...args: never[]) => T): T {
  if (resource.data instanceof kind) return resource.data
  throw new ProtocolError(resource.id, 0, `${resource.iface.name}@${resource.id} cannot be used here`)
}
