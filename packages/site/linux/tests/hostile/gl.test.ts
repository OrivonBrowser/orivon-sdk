// The OpenGL decoder against a program that writes what it likes into its ring, or opens too much. WebGL
// is a stand-in that takes every call and counts its contexts.
import { hello } from '../../src/display/hello.ts'
import { beforeAll, describe, expect, it } from 'vitest'
import { Connection } from '../../src/display/gl/connection.ts'
import { OP } from '../../src/display/gl/gen/ops.ts'
import { std140 } from '../../src/display/gl/calls-program.ts'
import { swizzled } from '../../src/display/gl/swizzle.ts'
import { GET } from '../../src/display/gl/get-kinds.ts'
import { RING } from '../../src/display/gl/layout.ts'
import { createGpuServer } from '../../src/display/gl/server.ts'
import type { FromHost, ToHost } from '../../src/seams.ts'
import { Random } from './random.ts'

const SEEDS = Number(process.env.FUZZ_SEEDS ?? 8)
const SIZE = 1 << 20
let contexts = 0, looks = 0

function webgl (): unknown {
  let lost = false
  contexts++
  const own: Record<string, unknown> = {
    getExtension: (name: string) => name === 'WEBGL_lose_context' ? { loseContext: () => { if (!lost) { lost = true; contexts-- } } } : null,
    isContextLost: () => lost,
    getQueryParameter: () => false,
    fenceSync: () => ({}),
    getSyncParameter: () => { looks++; return 0 },
    getParameter: () => null,
    getError: () => 0,
  }
  return new Proxy(own, { get: (t, key: string) => key in t ? t[key] : /^[A-Z0-9_]+$/.test(key) ? 1 : key.startsWith('create') ? () => ({}) : () => null })
}

beforeAll(() => {
  Reflect.set(globalThis, 'OffscreenCanvas', class {
    width = 1
    height = 1
    addEventListener (): void {}
    getContext (): unknown { return webgl() }
    transferToImageBitmap (): unknown { return { close: () => {} } }
  })
  Reflect.set(globalThis, 'WebGL2RenderingContext', new Proxy({}, { get: () => 1 }))
})

class Program {
  readonly memory = new WebAssembly.Memory({ initial: 32, maximum: 32, shared: true })
  private readonly head = new Int32Array(this.memory.buffer, 0, RING.HEADER_BYTES / 4)
  private written = 0
  readonly said: string[] = []
  readonly connection: Connection

  constructor () {
    this.head[RING.MAGIC / 4] = RING.MAGIC_VALUE
    this.head[RING.VERSION / 4] = RING.VERSION_VALUE
    this.head[RING.BYTES / 4] = SIZE
    this.connection = new Connection(1, { memory: this.memory, address: 0, offset: 0, length: RING.DATA_AT + SIZE }, { set: () => {} }, t => { this.said.push(t) })
    void this.connection.run()
  }

  record (op: number, words: readonly number[], flags = 0): void {
    const bytes = (8 + words.length * 4 + 7) & ~7
    let at = this.written % SIZE
    if (bytes > SIZE - at) { this.put(at, [RING.OP_PAD, SIZE - at]); this.written += SIZE - at; at = 0 }
    this.put(at, [(flags << 16) | op, bytes, ...words])
    this.written += bytes
    Atomics.store(this.head, RING.HEAD / 4, this.written | 0)
    Atomics.notify(this.head, RING.HEAD / 4)
  }

  private put (at: number, words: readonly number[]): void {
    new Uint32Array(this.memory.buffer, RING.DATA_AT + at, words.length).set(words.map(w => w >>> 0))
  }

  get dead (): boolean { return Atomics.load(this.head, RING.STATE / 4) === RING.DEAD }
  get done (): boolean { return (Atomics.load(this.head, RING.TAIL / 4) >>> 0) === (this.written >>> 0) }
  async drained (ms = 15000): Promise<boolean> {
    const until = Date.now() + ms
    while (!this.dead && !this.done && Date.now() < until) await new Promise(r => setTimeout(r, 1))
    return this.dead || this.done
  }
}

const context = (program: Program, id: number): void => {
  program.record(OP.CreateContext, [id, 0, 3, 1, 1, 1, 0])
  program.record(OP.SurfaceSize, [1, 64, 64, 1])
  program.record(OP.MakeCurrent, [id, 1, 1])
}

describe('random records', () => {
  it('end connections, and never the decoder', { timeout: 600000 }, async () => {
    const ops = Object.values(OP)
    for (let seed = 1; seed <= SEEDS; seed++) {
      const random = new Random(seed)
      let program = new Program()
      context(program, 1)
      for (let round = 0; round < 1500; round++) {
        if (program.dead) { program.connection.close(); program = new Program(); context(program, 1) }
        const words = Array.from({ length: random.below(random.pick([4, 12, 24])) }, () => random.chance(75) ? random.below(random.pick([2, 8, 64])) : random.word())
        const op = random.pick(ops)
        program.record(op, words, random.below(2))
        if (random.chance(10)) expect(await program.drained(), `seed ${seed} op ${op}`).toBe(true)
      }
      program.connection.close()
    }
  })
})

describe('a program that asks for too much', () => {
  it('cannot take the WebGL contexts of the page', async () => {
    const before = contexts
    // A browser keeps four in a Worker: the connections of one program share its decoder's four (tests/gl/decoders.mjs
    // has the page's sixteen, and the screen's own).
    const programs = [0, 1, 2].map(() => new Program())
    for (const program of programs) {
      for (let id = 1; id <= 100; id++) program.record(OP.CreateContext, [id, 0, 3, 1, 1, 1, 0], 1)
      await program.drained()
    }
    expect(contexts - before).toBe(4)
    for (const program of programs) program.connection.close()
    expect(contexts).toBe(before)
  })

  it('cannot leave contexts behind by making one name again', async () => {
    const before = contexts
    const program = new Program()
    for (let i = 0; i < 20; i++) program.record(OP.CreateContext, [1, 0, 3, 1, 1, 1, 0], 1)
    program.record(OP.DestroyContext, [1])
    await program.drained()
    expect(contexts).toBe(before)
    program.connection.close()
  })

  it('is not waited for without end for a query that was never begun', async () => {
    const program = new Program()
    context(program, 1)
    program.record(OP.Get, [GET.QUERY_OBJECT, 5, 1, 0, 0, 0], 1)
    expect(await program.drained(12000)).toBe(true)
    program.connection.close()
  }, 20000)

  it('waits for a fence without spinning', async () => {
    const program = new Program()
    context(program, 1)
    program.record(OP.FenceCreate, [5])
    looks = 0
    program.record(OP.Get, [GET.WAIT_SYNC, 5, 0, 300, 0, 0], 1)
    expect(await program.drained()).toBe(true)
    expect(looks).toBeGreaterThan(1)
    // Two milliseconds of turns, then one a millisecond at most.
    expect(looks).toBeLessThan(4000)
    program.connection.close()
  })

  it('cannot name more in one record than the library does', async () => {
    for (const [op, words] of [[OP.DeleteNamed, [1, 1 << 20, 4]], [OP.glDrawBuffers, [1 << 20, 4]]] as const) {
      const program = new Program()
      new Int32Array(program.memory.buffer)[RING.SELF / 4] = 0
      context(program, 1)
      program.record(op, words)
      await program.drained()
      expect(program.dead).toBe(true)
      expect(program.said.join()).toContain('more than')
      program.connection.close()
    }
  })

  it('cannot hold the Worker with a long shader', () => {
    const started = performance.now()
    std140('layout('.repeat(200000))
    swizzled('uniform sampler2D a;' + 'texture(a,'.repeat(100000))
    expect(performance.now() - started).toBeLessThan(2000)
  })

  it('cannot keep state without end', async () => {
    const program = new Program()
    context(program, 1)
    for (let i = 0; i < 20000; i++) program.record(OP.glEnable, [1000 + i])
    await program.drained()
    expect(program.connection.current?.state.size).toBeLessThanOrEqual(4096)
    program.connection.close()
  })

  it('gets frame tokens no other program has', async () => {
    const tokens: number[] = []
    const programs = [0, 1].map(() => {
      const sent: ToHost[] = []
      const server = createGpuServer(m => { sent.push(m) }, { set: () => {} })
      const memory = new WebAssembly.Memory({ initial: 32, maximum: 32, shared: true })
      new Int32Array(memory.buffer).set([RING.MAGIC_VALUE, RING.VERSION_VALUE, 1, SIZE])
      server.receive({ type: 'open', connection: 1, pid: 1 })
      const data: FromHost = { type: 'data', connection: 1, bytes: new TextEncoder().encode(hello('gl')), files: [{ file: 1, kind: 'memory', size: RING.DATA_AT + SIZE, views: [{ memory, address: 0, offset: 0, length: RING.DATA_AT + SIZE }] }] }
      server.receive(data)
      return { server, memory }
    })
    await new Promise(r => setTimeout(r, 20))
    for (const { server, memory } of programs) {
      tokens.push(new Int32Array(memory.buffer)[RING.CONN / 4] ?? 0)
      server.receive({ type: 'close', connection: 1 })
    }
    expect(new Set(tokens).size).toBe(2)
  })

  it('has a descriptor it sends later given back', () => {
    const sent: ToHost[] = []
    const server = createGpuServer(m => { sent.push(m) }, { set: () => {} })
    server.receive({ type: 'open', connection: 1, pid: 1 })
    server.receive({ type: 'data', connection: 1, bytes: new TextEncoder().encode('no\n'), files: [{ file: 4, kind: 'memory', size: 16, views: [] }] })
    expect(sent).toContainEqual({ type: 'release', file: 4 })
  })
})
