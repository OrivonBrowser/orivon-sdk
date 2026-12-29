// Enough of an X server for the window manager to start: it answers what asks for a reply, and keeps the requests.
import { WindowManager } from '../../src/display/xwm/manager.js'
import type { XwmShell } from '../../src/display/xwm/shell.js'

const ROOT = 0x100
/** Core requests that have a reply: atoms, geometry, properties, extensions. */
const REPLY = new Set([14, 16, 17, 20, 98])
const EXTENSIONS = { Composite: 130, XFIXES: 140 } as Record<string, number>

export class StandInXServer {
  /** The opcodes of what the window manager asked, in order. */
  readonly asked: number[] = []
  /** Every request, whole, in the order it came. */
  readonly sent: Uint8Array[] = []
  readonly atoms = new Map<string, number>()
  /** Properties by `window:atom`, as 32-bit words. */
  readonly properties = new Map<string, number[]>()
  /** Properties of text, by `window:atom`. */
  readonly text = new Map<string, string>()
  readonly manager: WindowManager
  /** Windows that are destroyed by the time they are asked about: BadWindow. */
  readonly gone = new Set<number>()
  private sequence = 0
  private greeted = false

  constructor (shell: Partial<XwmShell>) {
    const quiet = (): void => {}
    this.manager = new WindowManager({ send: bytes => { queueMicrotask(() => { this.take(bytes) }) }, close: quiet }, {
      canvas: () => ({ width: 800, height: 600 }), show: quiet, hide: quiet, iconify: quiet, retitle: quiet, activate: quiet, raise: quiet, fullscreen: quiet, grab: quiet, report: quiet, clipboard: undefined, ...shell,
    })
  }

  packet (type: number, fill: (view: DataView, bytes: Uint8Array) => void, extra = 0): void {
    const bytes = new Uint8Array(32 + extra), view = new DataView(bytes.buffer)
    bytes[0] = type
    view.setUint16(2, this.sequence & 0xffff, true)
    if (type === 1) view.setUint32(4, extra / 4, true)
    fill(view, bytes)
    this.manager.receive(bytes)
  }

  private take (bytes: Uint8Array): void {
    if (!this.greeted) {
      this.greeted = true
      const setup = new Uint8Array(80), view = new DataView(setup.buffer)
      setup[0] = 1
      view.setUint16(6, 18, true)
      view.setUint32(12, 0x200000, true)
      view.setUint32(16, 0x1fffff, true)
      setup[28] = 1
      view.setUint32(40, ROOT, true)
      this.manager.receive(setup)
      return
    }
    this.sequence++
    const view = new DataView(bytes.buffer, bytes.byteOffset), opcode = bytes[0] as number
    this.asked.push(opcode)
    this.sent.push(bytes)
    if ((opcode === 20 || opcode === 14) && this.gone.has(view.getUint32(4, true))) { this.packet(0, (error, b) => { b[1] = 3; b[10] = opcode; error.setUint32(4, view.getUint32(4, true), true) }); return }
    const text = (): string => new TextDecoder().decode(bytes.subarray(8, 8 + view.getUint16(4, true)))
    if (opcode === 16) this.packet(1, reply => { reply.setUint32(8, this.atom(text()), true) })
    else if (opcode === 98) this.packet(1, reply => { reply.setUint8(8, 1); reply.setUint8(9, EXTENSIONS[text()] ?? 0); reply.setUint8(10, 90) })
    else if (opcode === 14) this.packet(1, reply => { reply.setUint16(16, 64, true); reply.setUint16(18, 64, true) })
    else if (opcode === 20 && this.text.has(`${view.getUint32(4, true)}:${view.getUint32(8, true)}`)) {
      const value = new TextEncoder().encode(this.text.get(`${view.getUint32(4, true)}:${view.getUint32(8, true)}`))
      this.packet(1, (reply, b) => { b[1] = 8; reply.setUint32(8, 31, true); reply.setUint32(16, value.length, true); b.set(value, 32) }, (value.length + 3) & ~3)
    } else if (opcode === 20) {
      const words = this.properties.get(`${view.getUint32(4, true)}:${view.getUint32(8, true)}`) ?? []
      this.packet(1, reply => {
        if (words.length === 0) return
        reply.setUint8(1, 32)
        reply.setUint32(8, 4, true)
        reply.setUint32(16, words.length, true)
        words.forEach((word, i) => { reply.setUint32(32 + i * 4, word, true) })
      }, words.length * 4)
    } else if (REPLY.has(opcode) || (opcode >= 128 && bytes[1] === 0)) this.packet(1, () => {})
  }

  atom (name: string): number {
    const known = this.atoms.get(name) ?? this.atoms.size + 200
    this.atoms.set(name, known)
    return known
  }

  /** The window of every request with this opcode. */
  targets (opcode: number): number[] { return this.sent.filter(b => b[0] === opcode).map(b => new DataView(b.buffer, b.byteOffset).getUint32(4, true)) }

  /** The words last written to this property of a window, or undefined. */
  written (window: number, property: string): number[] | undefined {
    const atom = this.atom(property)
    const last = this.sent.findLast(b => b[0] === 18 && new DataView(b.buffer, b.byteOffset).getUint32(4, true) === window && new DataView(b.buffer, b.byteOffset).getUint32(8, true) === atom)
    if (last === undefined) return undefined
    const view = new DataView(last.buffer, last.byteOffset)
    return Array.from({ length: view.getUint32(20, true) }, (_, i) => view.getUint32(24 + i * 4, true))
  }

  /** A client message to the root, about `window`. */
  message (window: number, type: string, words: readonly number[]): void {
    this.packet(33, view => { view.setUint32(4, window, true); view.setUint32(8, this.atom(type), true); words.forEach((word, i) => { view.setUint32(12 + i * 4, word, true) }) })
  }

  /** An event with these 32-bit words from offset 4. */
  event (type: number, words: readonly number[]): void {
    this.packet(type, view => { words.forEach((word, i) => { view.setUint32(4 + i * 4, word, true) }) })
  }

  /** A window that is made and asks to be shown. */
  async open (id: number): Promise<void> {
    this.event(16, [ROOT, id, 0, 0x00400040])
    this.event(20, [ROOT, id])
    await this.settle()
  }

  async settle (): Promise<void> { await new Promise(resolve => setTimeout(resolve, 5)) }
}
