// The core requests a window manager makes, and Composite's and XFixes'.
import type { XStream } from './stream.js'

/** A request of `size` bytes: opcode, the byte beside it, then 32-bit words from offset 4. */
function pack (size: number, opcode: number, data: number, words: readonly number[] = []): { bytes: Uint8Array, view: DataView } {
  const bytes = new Uint8Array((size + 3) & ~3)
  const view = new DataView(bytes.buffer)
  bytes[0] = opcode
  bytes[1] = data
  words.forEach((word, i) => { view.setUint32(4 + i * 4, word >>> 0, true) })
  return { bytes, view }
}

export interface Property { type: number, format: number, data: Uint8Array }

export const EventMask = {
  substructureNotify: 0x80000, substructureRedirect: 0x100000, propertyChange: 0x400000, focusChange: 0x200000, structureNotify: 0x20000,
}

export class Requests {
  readonly x: XStream
  constructor (x: XStream) {
    this.x = x
  }

  async atom (name: string): Promise<number> {
    const text = new TextEncoder().encode(name)
    const { bytes, view } = pack(8 + text.length, 16, 0)
    view.setUint16(4, text.length, true)
    bytes.set(text, 8)
    return (await this.x.reply(bytes)).getUint32(8, true)
  }

  async atomName (atom: number): Promise<string> {
    const reply = await this.x.reply(pack(8, 17, 0, [atom]).bytes)
    return new TextDecoder().decode(new Uint8Array(reply.buffer, 32, reply.getUint16(8, true)))
  }

  /** The whole property, or undefined. `max` bounds what is read. */
  async property (window: number, property: number, remove = false, max = 1 << 20): Promise<Property | undefined> {
    const { bytes } = pack(24, 20, remove ? 1 : 0, [window, property, 0, 0, max >> 2])
    const reply = await this.x.reply(bytes)
    const format = reply.getUint8(1)
    const type = reply.getUint32(8, true)
    if (type === 0) return undefined
    const length = reply.getUint32(16, true) * (format / 8)
    return { type, format, data: new Uint8Array(reply.buffer, 32, Math.min(length, reply.byteLength - 32)) }
  }

  changeProperty (window: number, property: number, type: number, format: 8 | 16 | 32, data: Uint8Array | readonly number[], mode = 0): void {
    let raw: Uint8Array
    if (data instanceof Uint8Array) raw = data
    else {
      raw = new Uint8Array(data.length * 4)
      const view = new DataView(raw.buffer)
      data.forEach((word, i) => { view.setUint32(i * 4, word >>> 0, true) })
    }
    const { bytes, view } = pack(24 + raw.length, 18, mode, [window, property, type])
    view.setUint8(16, format)
    view.setUint32(20, raw.length / (format / 8), true)
    bytes.set(raw, 24)
    this.x.request(bytes)
  }

  deleteProperty (window: number, property: number): void { this.x.request(pack(12, 19, 0, [window, property]).bytes) }

  /** `attributes`: mask bit and value, in the order of the protocol (ascending bit). */
  attributes (window: number, attributes: readonly (readonly [number, number])[]): void {
    const mask = attributes.reduce((all, [bit]) => all | bit, 0)
    this.x.request(pack(12 + attributes.length * 4, 2, 0, [window, mask, ...attributes.map(([, value]) => value)]).bytes)
  }

  async windowAttributes (window: number): Promise<{ overrideRedirect: boolean, mapState: number, inputOnly: boolean }> {
    const reply = await this.x.reply(pack(8, 3, 0, [window]).bytes)
    return { inputOnly: reply.getUint16(12, true) === 2, overrideRedirect: reply.getUint8(27) !== 0, mapState: reply.getUint8(26) }
  }

  async geometry (window: number): Promise<{ x: number, y: number, width: number, height: number, border: number }> {
    const reply = await this.x.reply(pack(8, 14, 0, [window]).bytes)
    return { x: reply.getInt16(12, true), y: reply.getInt16(14, true), width: reply.getUint16(16, true), height: reply.getUint16(18, true), border: reply.getUint16(20, true) }
  }

  createWindow (window: number, parent: number, x: number, y: number, width: number, height: number, eventMask = 0, overrideRedirect = false): void {
    const values: [number, number][] = []
    if (overrideRedirect) values.push([0x200, 1])
    if (eventMask !== 0) values.push([0x800, eventMask])
    const mask = values.reduce((all, [bit]) => all | bit, 0)
    const { bytes, view } = pack(32 + values.length * 4, 1, 0, [window, parent])
    view.setInt16(12, x, true)
    view.setInt16(14, y, true)
    view.setUint16(16, width, true)
    view.setUint16(18, height, true)
    view.setUint16(22, 1, true)  // InputOutput
    view.setUint32(28, mask, true)
    values.forEach(([, value], i) => { view.setUint32(32 + i * 4, value, true) })
    this.x.request(bytes)
  }

  destroyWindow (window: number): void { this.x.request(pack(8, 4, 0, [window]).bytes) }
  map (window: number): void { this.x.request(pack(8, 8, 0, [window]).bytes) }
  unmap (window: number): void { this.x.request(pack(8, 10, 0, [window]).bytes) }
  kill (window: number): void { this.x.request(pack(8, 113, 0, [window]).bytes) }

  /** ConfigureWindow with any of x, y, width, height, border, sibling, stack mode. */
  configure (window: number, values: { x?: number, y?: number, width?: number, height?: number, border?: number, sibling?: number, stack?: number }): void {
    const list = [values.x, values.y, values.width, values.height, values.border, values.sibling, values.stack]
    let mask = 0
    const words: number[] = []
    list.forEach((value, bit) => { if (value !== undefined) { mask |= 1 << bit; words.push(value >>> 0) } })
    const { bytes, view } = pack(12 + words.length * 4, 12, 0, [window])
    view.setUint16(8, mask, true)
    words.forEach((word, i) => { view.setUint32(12 + i * 4, word, true) })
    this.x.request(bytes)
  }

  focus (window: number, time = 0): void { this.x.request(pack(12, 42, 1, [window, time]).bytes) }

  /** `event` is 32 bytes. */
  sendEvent (destination: number, event: Uint8Array, mask = 0): void {
    const { bytes } = pack(44, 25, 0, [destination, mask])
    bytes.set(event, 12)
    this.x.request(bytes)
  }

  setSelectionOwner (window: number, selection: number, time = 0): void { this.x.request(pack(16, 22, 0, [window, selection, time]).bytes) }

  async selectionOwner (selection: number): Promise<number> { return (await this.x.reply(pack(8, 23, 0, [selection]).bytes)).getUint32(8, true) }

  convertSelection (requestor: number, selection: number, target: number, property: number, time = 0): void {
    this.x.request(pack(24, 24, 0, [requestor, selection, target, property, time]).bytes)
  }

  /** The cursor `shape` of the X cursor font, as a resource of its own. */
  fontCursor (shape: number): number {
    const font = this.x.newId()
    const name = new TextEncoder().encode('cursor')
    const open = pack(12 + name.length, 45, 0, [font])
    open.view.setUint16(8, name.length, true)
    open.bytes.set(name, 12)
    this.x.request(open.bytes)
    const cursor = this.x.newId()
    const { bytes, view } = pack(32, 94, 0, [cursor, font, font])
    view.setUint16(16, shape, true)
    view.setUint16(18, shape + 1, true)
    for (const offset of [26, 28, 30]) view.setUint16(offset, 0xffff, true)  // white behind black
    this.x.request(bytes)
    this.x.request(pack(8, 46, 0, [font]).bytes)
    return cursor
  }

  async extension (name: string): Promise<{ opcode: number, firstEvent: number } | undefined> {
    const text = new TextEncoder().encode(name)
    const { bytes, view } = pack(8 + text.length, 98, 0)
    view.setUint16(4, text.length, true)
    bytes.set(text, 8)
    const reply = await this.x.reply(bytes)
    return reply.getUint8(8) === 0 ? undefined : { opcode: reply.getUint8(9), firstEvent: reply.getUint8(10) }
  }

  /** Composite: every child of `window` draws into a buffer of its own, which rootless Xwayland shows as a surface. */
  async redirectSubwindows (opcode: number, window: number): Promise<void> {
    await this.x.reply(pack(12, opcode, 0, [0, 4]).bytes)
    this.x.request(pack(12, opcode, 2, [window, 1]).bytes)  // manual
  }

  async selectSelectionInput (opcode: number, window: number, selection: number): Promise<void> {
    await this.x.reply(pack(12, opcode, 0, [5, 0]).bytes)
    this.x.request(pack(16, opcode, 2, [window, selection, 7]).bytes)  // set owner, window destroy, client close
  }
}

/** A ClientMessage of format 32, as SendEvent takes it. */
export function clientMessage (window: number, type: number, data: readonly number[]): Uint8Array {
  const bytes = new Uint8Array(32)
  const view = new DataView(bytes.buffer)
  bytes[0] = 33
  bytes[1] = 32
  view.setUint32(4, window, true)
  view.setUint32(8, type, true)
  data.slice(0, 5).forEach((word, i) => { view.setUint32(12 + i * 4, word >>> 0, true) })
  return bytes
}
