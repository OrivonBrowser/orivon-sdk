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
  readonly atoms = new Map<string, number>()
  /** Properties by `window:atom`, as 32-bit words. */
  readonly properties = new Map<string, number[]>()
  readonly manager: WindowManager
  private sequence = 0
  private greeted = false

  constructor (shell: Partial<XwmShell>) {
    const quiet = (): void => {}
    this.manager = new WindowManager({ send: bytes => { queueMicrotask(() => { this.take(bytes) }) }, close: quiet }, {
      canvas: () => ({ width: 800, height: 600 }), show: quiet, hide: quiet, activate: quiet, fullscreen: quiet, grab: quiet, report: quiet, clipboard: undefined, ...shell,
    })
  }

  private packet (type: number, fill: (view: DataView, bytes: Uint8Array) => void, extra = 0): void {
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
    const text = (): string => new TextDecoder().decode(bytes.subarray(8, 8 + view.getUint16(4, true)))
    if (opcode === 16) this.packet(1, reply => { reply.setUint32(8, this.atom(text()), true) })
    else if (opcode === 98) this.packet(1, reply => { reply.setUint8(8, 1); reply.setUint8(9, EXTENSIONS[text()] ?? 0); reply.setUint8(10, 90) })
    else if (opcode === 14) this.packet(1, reply => { reply.setUint16(16, 64, true); reply.setUint16(18, 64, true) })
    else if (opcode === 20) {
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
