// A program that says what the protocol tables allow, and then some: real objects and made up ones,
// numbers at the edges, files of the wrong kind, lengths that lie.
import * as core from '../../src/display/wire/gen/core.js'
import * as input from '../../src/display/wire/gen/input.js'
import * as shell from '../../src/display/wire/gen/shell.js'
import * as surface from '../../src/display/wire/gen/surface.js'
import type { Interface } from '../../src/display/wire/object.js'
import type { Server } from '../../src/display/wire/server.js'
import type { PassedFile, ToHost } from '../../src/seams.js'
import type { Random } from './random.js'

export const tables = new Map(Object.values({ ...core, ...input, ...shell, ...surface })
  .flatMap(t => typeof t === 'object' && 'requests' in t ? [[t.name, t as Interface] as const] : []))

const GLOBALS = ['wl_compositor', 'wl_subcompositor', 'wl_shm', 'wl_output', 'wl_seat', 'wl_data_device_manager', 'xdg_wm_base', 'zxdg_output_manager_v1',
  'zxdg_decoration_manager_v1', 'org_kde_kwin_server_decoration_manager', 'xdg_activation_v1', 'zxdg_exporter_v2', 'zxdg_importer_v2', 'xwayland_shell_v1',
  'wp_viewporter', 'wp_fractional_scale_manager_v1', 'wp_presentation', 'wp_single_pixel_buffer_manager_v1', 'zwp_idle_inhibit_manager_v1',
  'wp_cursor_shape_manager_v1', 'zwp_primary_selection_device_manager_v1', 'zwp_text_input_manager_v3', 'zwp_pointer_constraints_v1',
  'zwp_relative_pointer_manager_v1', 'zwp_pointer_gestures_v1', 'orivon_frames_v1']

export class Fuzzer {
  private readonly objects = new Map<number, string>([[1, 'wl_display']])
  private next = 2
  private files = 0
  private queue: number[] = []
  private passed: PassedFile[] = []
  connection = 0
  closed = true
  private readonly port: { onmessage: ((event: MessageEvent) => void) | null, postMessage: (message: unknown) => void }
  private readonly memory = new WebAssembly.Memory({ initial: 4, maximum: 4, shared: true })
  private serials: number[] = []

  private readonly random: Random
  constructor (server: Server, random: Random, program: number) {
    this.random = random
    this.port = { onmessage: null, postMessage: message => { this.hear(message as ToHost) } }
    server.connect(this.port, program)
  }

  private host (data: unknown): void { this.port.onmessage?.({ data } as MessageEvent) }

  private hear (message: ToHost): void {
    if (message.type === 'close' && message.connection === this.connection) this.closed = true
    if (message.type !== 'data' || message.connection !== this.connection) return
    const { buffer, byteOffset, byteLength } = message.bytes
    const view = new DataView(buffer, byteOffset, byteLength)
    for (let at = 0; at + 8 <= byteLength;) {
      const word = view.getUint32(at + 4, true)
      // Serials the server sends, to be said back.
      if ((word >>> 16) >= 12 && this.serials.length < 64) this.serials.push(view.getUint32(at + 8, true))
      at += Math.max(8, word >>> 16)
    }
    for (const file of message.files) if (file.kind === 'pipe') file.port.close()
  }

  /** A fresh connection with every global bound. */
  open (): void {
    this.connection++
    this.closed = false
    this.objects.clear()
    this.objects.set(1, 'wl_display')
    this.next = 2
    this.queue = []
    this.passed = []
    this.host({ type: 'open', connection: this.connection, pid: 100 })
    const registry = this.next++
    this.message(1, 1, [registry])
    this.objects.set(registry, 'wl_registry')
    GLOBALS.forEach((name, at) => {
      const id = this.next++
      this.objects.set(id, name)
      this.message(registry, 0, [at + 1, ...this.text(name), tables.get(name)?.version ?? 1, id])
    })
    this.send()
  }

  private message (object: number, opcode: number, words: number[]): void {
    this.queue.push(object, (8 + words.length * 4) * 65536 + opcode, ...words)
  }

  private block (data: Uint8Array, length: number): number[] {
    const padded = new Uint8Array((data.length + 3) & ~3)
    padded.set(data)
    return [length, ...new Uint32Array(padded.buffer)]
  }

  private text (value: string): number[] {
    const data = new TextEncoder().encode(value + '\0')
    return this.block(data, data.length)
  }

  private file (): PassedFile {
    const file = ++this.files
    const kind = this.random.below(10)
    if (kind < 7) return { file, kind: 'memory', size: 262144, views: this.random.chance(80) ? [{ memory: this.memory, address: 0, offset: 0, length: 262144 }] : [] }
    if (kind < 9) return { file, kind: 'pipe', end: this.random.pick(['read', 'write']), port: new MessageChannel().port1 }
    return { file, kind: 'other' }
  }

  private of (wanted: string): number {
    const found = [...this.objects].filter(([, name]) => wanted === '' || name === wanted)
    if (found.length > 0 && this.random.chance(96)) return this.random.pick(found)[0]
    return this.random.pick([0, this.random.word(), this.random.pick([...this.objects.keys()])])
  }

  /** One request to one of its objects, mostly well formed. */
  one (): void {
    const random = this.random
    const [object, name] = random.pick([...this.objects])
    const table = tables.get(name)
    if (table === undefined || table.requests.length === 0) return
    const opcode = random.below(table.requests.length)
    const request = table.requests[opcode] as Interface['requests'][number]
    // wl_display.get_registry and a registry's bind are said by open().
    if ((name === 'wl_display' || name === 'wl_registry') && !random.chance(2)) return
    const words: number[] = []
    let typed = 0
    let made: [number, string] | undefined
    for (const letter of request[1].replaceAll('?', '')) {
      if (letter === 'i' || letter === 'u' || letter === 'f') words.push(random.chance(25) && this.serials.length > 0 ? random.pick(this.serials) : random.chance(75) ? random.below(70) : random.word())
      else if (letter === 's') words.push(...(random.chance(5) ? [random.word()] : this.text(random.pick(['', 'text/plain', 'a'.repeat(random.below(900)), 'window-1']))))
      else if (letter === 'a') words.push(...(random.chance(10) ? [random.word()] : this.block(new Uint8Array(random.below(32)), 16)))
      else if (letter === 'h') this.passed.push(this.file())
      else if (letter === 'o') {
        const wanted = request[2][typed++] ?? ''
        // Without one it could name, the request is left out, but for now and then.
        if (wanted !== '' && ![...this.objects.values()].includes(wanted) && !random.chance(2)) return
        words.push(this.of(wanted))
      }
      else {
        const wanted = request[2][typed++] ?? ''
        const id = random.chance(98) ? this.next++ : random.word()
        made = [id, wanted]
        words.push(id)
      }
    }
    if (random.chance(1)) words.push(random.word())
    if (random.chance(1)) words.pop()
    this.message(object, opcode, words.map(w => w >>> 0))
    // The server ends these itself: naming one later is nearly always too late.
    if (made !== undefined && made[1] !== 'wl_callback' && made[1] !== 'wp_presentation_feedback') this.objects.set(made[0], made[1])
    if (request[4]) this.objects.delete(object)
  }

  /** Sends what is queued, now and then in two halves. */
  send (): void {
    const bytes = new Uint8Array(new Uint32Array(this.queue).buffer)
    this.queue = []
    const files = this.passed.splice(0)
    const cut = this.random.chance(20) ? this.random.below(bytes.length + 1) : bytes.length
    this.host({ type: 'data', connection: this.connection, bytes: bytes.slice(0, cut), files })
    if (cut < bytes.length) this.host({ type: 'data', connection: this.connection, bytes: bytes.slice(cut), files: [] })
  }
}
