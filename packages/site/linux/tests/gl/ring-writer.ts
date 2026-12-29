// A program's side of a ring written by hand: what tab-cases.ts and decoders.ts send a decoder.
import { OP } from '../../src/display/gl/gen/ops.ts'
import { RING } from '../../src/display/gl/layout.ts'

export const SIZE = 1 << 20, SPACE = 2 << 20

export class RingWriter {
  readonly memory = new WebAssembly.Memory({ initial: 64, maximum: 64, shared: true })
  protected readonly head = new Int32Array(this.memory.buffer, 0, RING.HEADER_BYTES / 4)
  private written = 0

  constructor () {
    this.head[RING.MAGIC / 4] = RING.MAGIC_VALUE; this.head[RING.VERSION / 4] = RING.VERSION_VALUE; this.head[RING.BYTES / 4] = SIZE
  }

  put (op: number, ...words: number[]): void {
    const bytes = (8 + words.length * 4 + 7) & ~7
    new Uint32Array(this.memory.buffer, RING.DATA_AT + this.written % SIZE, 2 + words.length).set([op, bytes, ...words.map(w => w >>> 0)])
    this.written += bytes
    Atomics.store(this.head, RING.HEAD / 4, this.written)
    Atomics.notify(this.head, RING.HEAD / 4)
  }

  /** `data` goes where the calls with an address find it. */
  far (op: number, words: number[], data: ArrayBufferView): void {
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    const at = SPACE + this.used
    new Uint8Array(this.memory.buffer, at, bytes.length).set(bytes)
    this.used += (bytes.length + 7) & ~7
    this.put(op, ...words, bytes.length, at)
  }
  private used = 0

  async done (): Promise<number> {
    const end = performance.now() + 5000
    while ((Atomics.load(this.head, RING.TAIL / 4) >>> 0) !== this.written && performance.now() < end) await new Promise(resolve => setTimeout(resolve, 1))
    return new Uint32Array(this.memory.buffer, RING.REPLY_AT, 1)[0] as number
  }

  async pixel (): Promise<string> {
    const at = SPACE - 16
    this.put(OP.glReadPixels, 1, 1, 1, 1, 0x1908, 0x1401, at, 4, 0)
    await this.done()
    return Array.from(new Uint8Array(this.memory.buffer, at, 4)).join()
  }

  context (id: number, share = 0): void {
    this.put(OP.CreateContext, id, share, 3, 1, 0, 0, 0)
    this.put(OP.SurfaceSize, id, 4, 4, 0)
    this.current(id)
  }
  current (id: number): void { this.put(OP.MakeCurrent, id, id, id) }
  clear (r: number, g: number): void { this.put(OP.glClearColor, bits(r), bits(g), 0, bits(1)); this.put(OP.glClear, 0x4000) }

  /** A program whose triangle covers all, in one colour. */
  colour (name: number, r: number, g: number): void {
    this.program(name, 'attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }', `precision mediump float; void main() { gl_FragColor = vec4(${r}.0, ${g}.0, 0.0, 1.0); }`)
  }
  program (name: number, vertex: string, fragment: string): void {
    const text = (s: string): Uint8Array => new TextEncoder().encode(s)
    this.put(OP.glCreateProgram, name, 0)
    const stages: Array<[number, string]> = [[0x8b31, vertex], [0x8b30, fragment]]
    stages.forEach(([type, source], i) => {
      this.put(OP.glCreateShader, name + 1 + i, type)
      this.far(OP.glShaderSource, [name + 1 + i], text(source))
      this.put(OP.glCompileShader, name + 1 + i)
      this.put(OP.glAttachShader, name, name + 1 + i)
    })
    this.put(OP.glLinkProgram, name)
    this.put(OP.glUseProgram, name)
  }
  arrays (buffer: number, corners: number[]): void {
    this.put(OP.glBindBuffer, 0x8892, buffer)
    this.far(OP.glBufferData, [0x8892, 0x88e4], new Float32Array(corners))
    this.put(OP.glVertexAttribPointer, 0, 2, 0x1406, 0, 0, 0)
    this.put(OP.glEnableVertexAttribArray, 0)
  }
}
export const F = new Float32Array(1), U = new Uint32Array(F.buffer)
export const bits = (f: number): number => { F[0] = f; return U[0] as number }
export const ALL = [-1, -1, 3, -1, -1, 3]
export const NOTHING = [5, 5, 6, 5, 5, 6]
export const GREEN = '0,255,0,255'

