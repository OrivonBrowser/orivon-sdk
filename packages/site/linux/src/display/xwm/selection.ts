// The clipboard, joined: what an X program copies is offered to the rest of the display, and what was copied elsewhere is
// owned here for X programs to paste.
import { Atom, type Atoms } from './atoms.js'
import { latin1Of } from './compound.js'
import type { XwmShell } from './shell.js'
import { words } from './props.js'
import type { Requests } from './x11/requests.js'

/** What one paste may carry. */
const MAX_BYTES = 32 * 1024 * 1024
/** A single ChangeProperty; more goes by INCR. */
const CHUNK = 64 * 1024
const WAIT_MS = 5000
/** The kinds of one copy that are looked at: each one costs a question to the X server. */
const MAX_TARGETS = 256

interface Transfer { window: number, property: number, type: number, rest: Uint8Array, idle?: ReturnType<typeof setTimeout> }

export class Selections {
  firstEvent = 0
  private owned = false
  private ownTime = 0
  /** Reads waiting for a SelectionNotify, and the new values of an INCR one. */
  private notify: ((property: number) => void) | undefined
  private grown: (() => void) | undefined
  private reads: Promise<unknown> = Promise.resolve()
  private readonly sending: Transfer[] = []

  private readonly x: Requests
  private readonly atoms: Atoms
  private readonly shell: XwmShell
  private readonly window: number
  constructor (x: Requests, atoms: Atoms, shell: XwmShell, window: number) {
    this.x = x
    this.atoms = atoms
    this.shell = shell
    this.window = window
  }

  /** True when the event was the selection's. */
  event (e: DataView, type: number): boolean {
    const u = (at: number): number => e.getUint32(at, true)
    if (this.firstEvent !== 0 && type === this.firstEvent) {
      const owner = u(8)
      if (u(12) !== this.atoms.CLIPBOARD) return true
      // ICCCM's TIMESTAMP is when the selection was acquired, which XFIXES tells.
      if (owner === this.window) { this.ownTime = u(20); return true }
      this.owned = false
      if (owner !== 0) void this.copied()
      return true
    }
    if (type === 31) { if (u(8) === this.window) this.notify?.(u(20)); return true }
    if (type === 30) { this.request(u(4), u(8), u(12), u(16), u(20), u(24)); return true }
    if (type === 29) { this.owned = false; return true }
    if (type === 28) {
      const window = u(4), atom = u(8), state = e.getUint8(16)
      if (window === this.window && atom === this.atoms.ORIVON_SELECTION && state === 0) { this.grown?.(); return true }
      const at = this.sending.findIndex(t => t.window === window && t.property === atom)
      if (at >= 0 && state === 1) this.sendNext(at)
      return at >= 0
    }
    return false
  }

  /** An X program owns the clipboard: its types are offered, and read when asked. */
  private async copied (): Promise<void> {
    const targets = words(await this.read(this.atoms.TARGETS)).slice(0, MAX_TARGETS)
    const types = new Map<string, number>()
    for (const target of targets) {
      const name = await this.x.atomName(target)
      if (target === this.atoms.UTF8_STRING) types.set('text/plain;charset=utf-8', target)
      else if (name.includes('/')) types.set(name, target)
      else if (target === Atom.string && !types.has('text/plain')) types.set('text/plain', target)
    }
    if (types.size === 0) return
    this.shell.clipboard?.offered([...types.keys()], async type => {
      const target = types.get(type) ?? this.atoms.UTF8_STRING
      const got = await this.read(target)
      if (got === undefined) throw new Error('the X program that copied does not answer')
      // ICCCM's STRING is Latin-1, and everything outside X reads text as UTF-8.
      return target === Atom.string ? new TextEncoder().encode(new TextDecoder('latin1').decode(got.data)) : got.data
    })
  }

  /** One conversion at a time, into a property of our window. */
  private read (target: number): Promise<{ type: number, format: number, data: Uint8Array } | undefined> {
    const run = async (): Promise<{ type: number, format: number, data: Uint8Array } | undefined> => {
      const { atoms, x } = this
      const property = await this.wait(done => {
        this.notify = done
        x.convertSelection(this.window, atoms.CLIPBOARD, target, atoms.ORIVON_SELECTION)
      })
      this.notify = undefined
      if (property === undefined || property === 0) return undefined
      // Waiting for the next part is set up before the property is deleted, which asks for it.
      let next = this.wait<void>(done => { this.grown = () => done(undefined) })
      const first = await x.property(this.window, atoms.ORIVON_SELECTION, true, MAX_BYTES)
      if (first === undefined || first.type !== atoms.INCR) { this.grown = undefined; return first }
      const parts: Uint8Array[] = []
      let total = 0, type = 0, format = 8
      for (;;) {
        await next
        next = this.wait<void>(done => { this.grown = () => done(undefined) })
        const part = await x.property(this.window, atoms.ORIVON_SELECTION, true, MAX_BYTES)
        if (part === undefined || part.data.length === 0) break
        type = part.type
        format = part.format
        total += part.data.length
        if (total > MAX_BYTES) return undefined
        parts.push(part.data.slice())
      }
      this.grown = undefined
      const data = new Uint8Array(total)
      parts.reduce((at, part) => { data.set(part, at); return at + part.length }, 0)
      return { type, format, data }
    }
    const result = this.reads.then(run)
    this.reads = result.catch(() => undefined)
    return result
  }

  private wait<T> (start: (done: (value: T) => void) => void): Promise<T | undefined> {
    return new Promise(resolve => {
      const timer = setTimeout(() => { resolve(undefined) }, WAIT_MS)
      start(value => { clearTimeout(timer); resolve(value) })
    })
  }

  outsideChanged (): void {
    const outside = this.shell.clipboard?.outside
    if (outside !== undefined && outside.types.length > 0) {
      this.owned = true
      this.ownTime = 0
      this.x.setSelectionOwner(this.window, this.atoms.CLIPBOARD)
    } else if (this.owned) {
      this.owned = false
      this.x.setSelectionOwner(0, this.atoms.CLIPBOARD)
    }
  }

  private request (time: number, owner: number, requestor: number, selection: number, target: number, property: number): void {
    const answer = (written: number): void => {
      const event = new Uint8Array(32)
      const view = new DataView(event.buffer)
      event[0] = 31
      ;[time, requestor, selection, target, written].forEach((word, i) => { view.setUint32(4 + i * 4, word, true) })
      this.x.sendEvent(requestor, event)
    }
    const into = property === 0 ? target : property
    const outside = this.shell.clipboard?.outside
    if (owner !== this.window || selection !== this.atoms.CLIPBOARD || outside === undefined) { answer(0); return }
    void this.convert(requestor, target, into, outside).then(ok => { answer(ok ? into : 0) }, () => { answer(0) })
  }

  private async convert (requestor: number, target: number, property: number, outside: NonNullable<NonNullable<XwmShell['clipboard']>['outside']>): Promise<boolean> {
    const { atoms, x } = this
    const text = outside.types.find(t => t.startsWith('text/plain'))
    if (target === atoms.TIMESTAMP) { x.changeProperty(requestor, property, Atom.cardinal, 32, [this.ownTime]); return true }
    if (target === atoms.TARGETS) {
      const list = [atoms.TARGETS, atoms.TIMESTAMP, ...(text === undefined ? [] : [atoms.UTF8_STRING, atoms.TEXT, Atom.string])]
      for (const type of outside.types) list.push(await x.atom(type))
      const once = [...new Set(list)]
      x.changeProperty(requestor, property, Atom.atom, 32, once)
      return true
    }
    const isText = target === atoms.UTF8_STRING || target === atoms.TEXT || target === Atom.string
    const type = isText ? text : await x.atomName(target)
    if (type === undefined || !outside.types.includes(type)) return false
    const read = await outside.read(type)
    // Latin-1 has at least one byte for every four of UTF-8: what cannot fit is not converted at all.
    if (read.length > MAX_BYTES * 4) return false
    const data = isText && target === Atom.string ? latin1Of(read) : read
    if (data.length > MAX_BYTES) return false
    const as = target === atoms.TEXT ? atoms.UTF8_STRING : target
    if (data.length <= CHUNK) { x.changeProperty(requestor, property, as, 8, data); return true }
    // INCR: the requestor deletes the property to ask for each part.
    if (this.sending.length >= 8) this.forget(this.sending[0])
    const transfer: Transfer = { window: requestor, property, type: as, rest: data }
    this.sending.push(transfer)
    this.waitFor(transfer)
    x.attributes(requestor, [[0x800, 0x400000]])
    x.changeProperty(requestor, property, atoms.INCR, 32, [data.length])
    return true
  }

  private sendNext (at: number): void {
    const transfer = this.sending[at]
    if (transfer === undefined) return
    const part = transfer.rest.subarray(0, CHUNK)
    transfer.rest = transfer.rest.subarray(part.length)
    this.x.changeProperty(transfer.window, transfer.property, transfer.type, 8, part)
    if (part.length === 0) this.forget(transfer)
    else this.waitFor(transfer)
  }

  /** A requestor that is gone asks for nothing more: what was left for it is not kept. */
  private waitFor (transfer: Transfer): void {
    clearTimeout(transfer.idle)
    transfer.idle = setTimeout(() => { this.forget(transfer) }, WAIT_MS)
  }

  private forget (transfer: Transfer | undefined): void {
    if (transfer === undefined) return
    clearTimeout(transfer.idle)
    const at = this.sending.indexOf(transfer)
    if (at >= 0) this.sending.splice(at, 1)
  }
}
