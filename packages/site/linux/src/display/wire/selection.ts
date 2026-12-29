// Copy and paste: the clipboard and the primary selection are the same exchange under two sets of names.
import type { PassedFile } from '../../seams.js'
import type { Client } from './client.js'
import { type Resource, dataOf } from './object.js'

/** What can be pasted: a program's source, or what lies outside the page. */
export interface Offered {
  types: readonly string[]
  /** Writes the content to a pipe's port and ends it. */
  send: (type: string, port: MessagePort) => void
  cancel: () => void
}

/** The write end a program passed to receive into, or gave up on. */
export function port (file: PassedFile): MessagePort | undefined {
  return file.kind === 'pipe' && file.end === 'write' ? file.port : undefined
}

export class Source implements Offered {
  readonly types: string[] = []
  actions = 0
  actionsSet = false
  /** Set once it was used as a selection or a drag: a source is used once. */
  used = false

  readonly resource: Resource
  private readonly write: (type: string, port: MessagePort) => void
  private readonly cancelled: () => void
  constructor (resource: Resource, write: (type: string, port: MessagePort) => void, cancelled: () => void) {
    this.resource = resource
    this.write = write
    this.cancelled = cancelled
  }

  offer (type: string | null): void {
    // A MIME type is short; every one is sent to every program that may paste.
    if (type !== null && type.length <= 256 && this.types.length < 256) this.types.push(type)
  }

  send (type: string, to: MessagePort): void {
    if (this.resource.alive && this.types.includes(type)) this.write(type, to)
    else to.postMessage(null)
  }

  cancel (): void { if (this.resource.alive) this.cancelled() }
}

/** How one protocol says it. */
export interface Words {
  /** A new offer object announced to `device`, with its types, then as the selection. */
  announce: (device: Resource, offered: Offered | undefined) => void
}

export class Selection {
  private readonly devices: Resource[] = []
  current: Offered | undefined
  private focused: Client | undefined
  private onChange: ((offered: Offered | undefined) => void) | undefined

  private readonly words: Words
  constructor (words: Words) {
    this.words = words
  }

  watch (run: (offered: Offered | undefined) => void): void { this.onChange = run }

  addDevice (device: Resource): void {
    this.devices.push(device)
    device.onDestroy(() => { this.devices.splice(this.devices.indexOf(device), 1) })
    if (device.client === this.focused) this.words.announce(device, this.current)
  }

  devicesOf (client: Client): Resource[] { return this.devices.filter(d => d.client === client) }

  set (next: Offered | undefined, fromProgram: boolean): void {
    const before = this.current
    if (before === next) return
    this.current = next
    before?.cancel()
    if (this.focused !== undefined) for (const device of this.devicesOf(this.focused)) this.words.announce(device, next)
    if (fromProgram) this.onChange?.(next)
  }

  focus (client: Client | undefined): void {
    if (client === this.focused) return
    this.focused = client
    if (client !== undefined) for (const device of this.devicesOf(client)) this.words.announce(device, this.current)
  }

  /** The source object of the current selection goes: the selection is empty. */
  gone (source: Offered): void { if (this.current === source) this.set(undefined, false) }
}

export const sourceOf = (resource: Resource | null): Source | undefined => resource === null ? undefined : dataOf(resource, Source)
