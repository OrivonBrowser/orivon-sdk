// What the person drops on an X window: the window manager is the drag's source and speaks XDND to the window, which
// then reads XdndSelection. A window without XdndAware (xterm) takes no drop, as on Linux.
import { Atom, type Atoms } from './atoms.js'
import { latin1Of } from './compound.js'
import { words } from './props.js'
import { type Requests, clientMessage } from './x11/requests.js'

const VERSION = 5
const WAIT_MS = 2000

interface Going { window: number, offers: ReadonlyMap<string, string>, types: Map<number, string>, dropped: boolean, timer?: ReturnType<typeof setTimeout> }

export class Dnd {
  private going: Going | undefined

  private readonly x: Requests
  private readonly atoms: Atoms
  private readonly source: number
  constructor (x: Requests, atoms: Atoms, source: number) {
    this.x = x
    this.atoms = atoms
    this.source = source
  }

  async drop (window: number, offers: ReadonlyMap<string, string>, at: { x: number, y: number }): Promise<void> {
    const { x, atoms, source } = this
    this.end(true)
    const aware = words(await x.property(window, atoms.XdndAware))[0]
    if (aware === undefined || offers.size === 0) return
    const types = new Map<number, string>()
    for (const name of offers.keys()) types.set(await x.atom(name), name)
    const going: Going = { window, offers, types, dropped: false }
    this.going = going
    const ids = [...types.keys()]
    x.changeProperty(source, atoms.XdndTypeList, Atom.atom, 32, ids)
    x.setSelectionOwner(source, atoms.XdndSelection)
    const version = Math.min(VERSION, aware)
    this.tell(window, atoms.XdndEnter, [source, (version << 24) | (ids.length > 3 ? 1 : 0), ids[0] ?? 0, ids[1] ?? 0, ids[2] ?? 0])
    this.tell(window, atoms.XdndPosition, [source, 0, ((at.x & 0xffff) << 16) | (at.y & 0xffff), 0, atoms.XdndActionCopy])
    going.timer = setTimeout(() => { this.end(true) }, WAIT_MS)
  }

  /** True when the event was the drag's. */
  event (e: DataView, type: number): boolean {
    const { atoms } = this
    const going = this.going
    const u = (at: number): number => e.getUint32(at, true)
    if (type === 30 && u(16) === atoms.XdndSelection) { this.request(u(4), u(12), u(16), u(20), u(24)); return true }
    if (type !== 33 || (u(8) !== atoms.XdndStatus && u(8) !== atoms.XdndFinished)) return false
    if (going === undefined || u(12) !== going.window) return true
    if (u(8) === atoms.XdndFinished) { this.end(false); return true }
    if (going.dropped) return true
    if ((u(16) & 1) === 0) { this.end(true); return true }
    going.dropped = true
    this.tell(going.window, atoms.XdndDrop, [this.source, 0, 0])
    clearTimeout(going.timer)
    // The window reads the files after the drop, and may take long over it.
    going.timer = setTimeout(() => { this.end(false) }, 15 * WAIT_MS)
    return true
  }

  private request (time: number, requestor: number, selection: number, target: number, property: number): void {
    const value = this.going?.offers.get(this.going.types.get(target) ?? '')
    const into = property === 0 ? target : property
    const bytes = value === undefined ? undefined : new TextEncoder().encode(value)
    if (bytes !== undefined) this.x.changeProperty(requestor, into, target, 8, target === Atom.string ? latin1Of(bytes) : bytes)
    const event = new Uint8Array(32)
    const view = new DataView(event.buffer)
    event[0] = 31
    ;[time, requestor, selection, target, value === undefined ? 0 : into].forEach((word, i) => { view.setUint32(4 + i * 4, word, true) })
    this.x.sendEvent(requestor, event)
  }

  private tell (window: number, message: number, data: readonly number[]): void {
    this.x.sendEvent(window, clientMessage(window, message, data))
  }

  end (leave: boolean): void {
    const going = this.going
    if (going === undefined) return
    this.going = undefined
    clearTimeout(going.timer)
    if (leave && !going.dropped) this.tell(going.window, this.atoms.XdndLeave, [this.source])
  }
}
