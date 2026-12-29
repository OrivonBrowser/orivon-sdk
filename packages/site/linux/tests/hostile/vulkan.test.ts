// The Vulkan decoder against a program that writes what it likes into its ring: the connection ends, and
// the display Worker stays free and within its limits. WebGPU is a stand-in that takes every call.
import { hello } from '../../src/display/hello.ts'
import { beforeAll, describe, expect, it } from 'vitest'
import { vkApi, VkConnection } from '../../src/display/vk/index.ts'
import { CMD, OP, Reader, RING, STATUS } from '../../src/display/vk/wire.ts'
import { createGpuServer } from '../../src/display/gl/server.ts'
import { lasting } from '../../src/display/vk/naga.ts'
import { Objects } from '../../src/display/vk/objects.ts'
import type { ToHost } from '../../src/seams.ts'
import { Random } from './random.ts'

const SEEDS = Number(process.env.FUZZ_SEEDS ?? 8)

/** Answers every property with itself: an object, a function, a promise of the same. */
const anything = (values: Record<string, unknown> = {}): never => {
  const made: unknown = new Proxy(function () {}, {
    get: (_t, key) => key === 'then' ? undefined : key === Symbol.iterator ? [][Symbol.iterator].bind([]) : key === Symbol.toPrimitive ? () => 1
      : typeof key === 'string' && key in values ? values[key] : key in values ? values[key as string] : made,
    apply: () => made,
  })
  return made as never
}

beforeAll(() => {
  const flags = new Proxy({}, { get: () => 1 })
  for (const name of ['GPUBufferUsage', 'GPUTextureUsage', 'GPUShaderStage', 'GPUMapMode']) Reflect.set(globalThis, name, flags)
})

let destroyed = 0
let lose: (info: { reason: string, message: string }) => void = () => {}
const device = (): never => anything({
  destroy: () => { destroyed++ },
  createBuffer: () => anything({ size: 1 << 16, mapState: 'unmapped', getMappedRange: () => new ArrayBuffer(1 << 16) }),
  createTexture: () => anything({ usage: 0x1f }),
  limits: { maxTextureDimension2D: 8192, maxVertexBuffers: 8 },
  popErrorScope: async () => null,
  queue: anything({ onSubmittedWorkDone: async () => {} }),
  lost: new Promise(resolve => { lose = resolve as typeof lose }),
})
const gpu = (): never => anything({ requestAdapter: async () => anything({ requestDevice: async () => device(), features: new Set(), limits: anything() }) })

class Program {
  readonly memory = new WebAssembly.Memory({ initial: 64, maximum: 64, shared: true })
  readonly head = new Int32Array(this.memory.buffer, 0, RING.headerBytes / 4)
  private readonly data = new Uint32Array(this.memory.buffer, RING.dataAt, RING.bytes / 4)
  private written = 0
  readonly said: string[] = []
  readonly connection: VkConnection

  constructor () {
    this.head.set([RING.magic, RING.version, RING.apiVk, RING.bytes, 0])
    this.connection = new VkConnection({ memory: this.memory, address: 0, conn: 1, gpu: gpu(), translator: async () => anything(), frames: { set: () => {} }, log: t => { this.said.push(t) } })
  }

  record (op: number, words: readonly number[], length?: number): boolean {
    const bytes = length ?? ((8 + words.length * 4 + 7) & ~7)
    let at = this.written % RING.bytes
    const room = RING.bytes - at
    // A record that claims more than there is left is still written as far as its words go.
    const pad = 8 + words.length * 4 + 8 > room ? room : 0
    if (((this.written + pad + Math.max(8, 8 + words.length * 4 + 8) - (Atomics.load(this.head, RING.tail / 4) >>> 0)) >>> 0) > RING.bytes) return false
    if (pad > 0) { this.data.set([0, pad], at / 4); this.written += pad; at = 0 }
    this.data.set([op, bytes, ...words.map(w => w >>> 0)], at / 4)
    this.written += bytes >= 8 && bytes % 8 === 0 && bytes <= RING.bytes - at ? bytes : (8 + words.length * 4 + 7) & ~7
    Atomics.store(this.head, RING.head / 4, this.written | 0)
    Atomics.notify(this.head, RING.head / 4)
    return true
  }

  get dead (): boolean { return Atomics.load(this.head, RING.state / 4) === RING.dead }
  async drained (): Promise<void> {
    const until = Date.now() + 20000
    while (Date.now() < until && !this.dead && (Atomics.load(this.head, RING.tail / 4) >>> 0) !== (this.written >>> 0)) await new Promise(r => setTimeout(r, 1))
    expect(this.dead || (Atomics.load(this.head, RING.tail / 4) >>> 0) === (this.written >>> 0)).toBe(true)
  }
}

async function ready (): Promise<Program> {
  const program = new Program()
  program.record(OP.hello, [])
  program.record(OP.device, [])
  await program.drained()
  return program
}

describe('random records', () => {
  it('end connections, and never the Worker', { timeout: 600000 }, async () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const random = new Random(seed)
      let program = await ready()
      for (let round = 0; round < 1500; round++) {
        if (program.dead) { program.connection.close(); program = await ready() }
        const words = Array.from({ length: random.below(random.pick([4, 12, 24])) }, () => random.chance(70) ? random.below(random.pick([2, 8, 64])) : random.word())
        const op = random.below(Object.keys(OP).length + 2)
        program.record(op, words, random.chance(2) ? random.word() : undefined)
        if (random.chance(20)) await program.drained().catch(e => { throw new Error(`seed ${seed} round ${round} op ${op} [${words.join()}] ${program.said.at(-1)}`, { cause: e }) })
      }
      await program.drained()
      program.connection.close()
    }
  })
})

describe('a program that asks for too much', () => {
  const ends = async (program: Program, why: string): Promise<void> => {
    await program.drained()
    expect(program.dead).toBe(true)
    expect(program.said.join('\n')).toContain(why)
  }

  it('cannot hold more than 2 GiB of buffers', async () => {
    const program = await ready()
    for (let id = 1; id <= 4; id++) program.record(OP.buffer, [id, 0x40000000, 0, 0])
    await ends(program, '2 GiB')
  })

  it('cannot describe an image that would be cleared for ever', async () => {
    const program = await ready()
    program.record(OP.image, [1, 1, 37, 4, 4, 1, 0xffffffff, 0xffffffff, 1, 0x10, 0])
    await ends(program, 'larger than there is')
  })

  it('cannot have copies and clears walked for ever', async () => {
    const submit = async (commands: number[][], why: string): Promise<void> => {
      const program = await ready()
      program.record(OP.buffer, [1, 0x10000000, 0, 0])
      program.record(OP.image, [2, 1, 37, 4, 16384, 1, 1, 2048, 1, 0x10, 0])
      const words = commands.flatMap(([op = 0, ...args]) => [op, 8 + args.length * 4 + (args.length % 2) * 4, ...args, ...(args.length % 2 === 1 ? [0] : [])])
      const at = 3 << 20
      new Uint32Array(program.memory.buffer, at, words.length).set(words)
      program.record(OP.submit, [1, 0, 0, 0, 1, at, words.length * 4])
      await ends(program, why)
    }
    // Rows of one texel, far more than the image has.
    await submit([[CMD.imageToBuffer, 2, 1, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0x3ffffff, 1, 0]], 'larger than its image')
    await submit(Array.from({ length: 1000 }, () => [CMD.clearColor, 2, 0, 0, 0, 0, 0, 1, 0, 2048]), 'too many copies and clears')
  })

  it('gives back what an object held when it takes its id again', () => {
    let live = 0
    const objects = new Objects(() => ({ createBuffer: () => { live++; return { destroy: () => { live-- } } } }) as never)
    for (let i = 0; i < 50; i++) objects.buffer(new Reader(Uint32Array.of(7, 0x40000000, 0, 0)))
    expect(live).toBe(1)
  })

  it('gives its device and its place back when it ends by its own fault', async () => {
    const sent: ToHost[] = []
    const server = createGpuServer(m => { sent.push(m) }, { set: () => {} }, { vk: vkApi({ gpu: gpu(), translator: async () => anything(), frames: { set: () => {} }, log: () => {}, send: m => { sent.push(m) } }) })
    const before = destroyed
    for (let connection = 1; connection <= 10; connection++) {
      const memory = new WebAssembly.Memory({ initial: 64, maximum: 64, shared: true }), head = new Int32Array(memory.buffer)
      head.set([RING.magic, RING.version, RING.apiVk, RING.bytes, 0])
      // A device, and then a record there is none of.
      new Uint32Array(memory.buffer, RING.dataAt).set([OP.hello, 8, OP.device, 8, 9999, 8])
      head[RING.head / 4] = 24
      server.receive({ type: 'open', connection, pid: 1 })
      server.receive({ type: 'data', connection, bytes: new TextEncoder().encode(hello('vk')), files: [{ file: connection, kind: 'memory', size: RING.fileBytes, views: [{ memory, address: 0, offset: 0, length: RING.fileBytes }] }] })
      await expect.poll(() => sent.some(m => m.type === 'release' && m.file === connection)).toBe(true)
    }
    expect(destroyed - before).toBe(10)
  })

  it('has a ring that is none refused, not the server', () => {
    const sent: ToHost[] = []
    const server = createGpuServer(m => { sent.push(m) }, { set: () => {} }, { vk: vkApi({ gpu: undefined, translator: async () => anything(), frames: { set: () => {} }, log: () => {}, send: m => { sent.push(m) } }) })
    const memory = new WebAssembly.Memory({ initial: 64, maximum: 64, shared: true })
    server.receive({ type: 'open', connection: 1, pid: 1 })
    server.receive({ type: 'data', connection: 1, bytes: new TextEncoder().encode(hello('vk')), files: [{ file: 1, kind: 'memory', size: 16, views: [{ memory, address: 0, offset: 0, length: 16 }] }, { file: 2, kind: 'other' }] })
    for (const message of [{ type: 'release', file: 1 }, { type: 'release', file: 2 }, { type: 'close', connection: 1 }]) expect(sent).toContainEqual(message)
  })

  it('cannot spoil the translator for the next program', () => {
    let made = 0
    const translate = lasting(() => { made++; return code => { if (code.length > 0) throw new RangeError('Maximum call stack size exceeded'); return anything() } })
    translate(new Uint32Array(), [], 0, [], [])
    expect(() => translate(new Uint32Array(1), [], 0, [], [])).toThrow('stack')
    translate(new Uint32Array(), [], 0, [], [])
    expect(made).toBe(2)
  })

  it('cannot ask for a list longer than its record', () => {
    expect(() => new Reader(new Uint32Array(2)).list(0xffffffff)).toThrow('too short')
  })

  it('cannot keep the Worker to itself with a full ring', async () => {
    const program = await ready()
    let records = 0
    while (program.record(OP.destroy, [1, 0])) records++
    const tail = (): number => Atomics.load(program.head, RING.tail / 4) >>> 0
    const before = tail()
    let turns = 0
    const timer = setInterval(() => { if (tail() !== before) turns++ }, 1)
    await program.drained()
    clearInterval(timer)
    expect(records).toBeGreaterThan(50000)
    expect(turns).toBeGreaterThan(0)
    program.connection.close()
  })

  it('is refused a ring outside its memory', () => {
    const memory = new WebAssembly.Memory({ initial: 1, maximum: 1, shared: true })
    for (const address of [-8, 65536, 1 << 30]) {
      expect(() => new VkConnection({ memory, address, conn: 1, gpu: undefined, translator: async () => anything(), frames: { set: () => {} }, log: () => {} })).toThrow('outside')
    }
  })
})

describe('a graphics card that is lost', () => {
  it('is told to the program, which would wait for pictures that never come', async () => {
    const program = await ready()
    const status = new Int32Array(program.memory.buffer, STATUS.at, 2)
    expect(status[STATUS.lost]).toBe(0)
    lose({ reason: 'unknown', message: 'reset' })
    await expect.poll(() => Atomics.load(status, STATUS.lost)).toBe(1)
    expect(program.said.join()).toContain('reset')
    program.connection.close()
  })

  it('can be followed by a new device, as Vulkan has it', async () => {
    const program = await ready()
    const status = new Int32Array(program.memory.buffer, STATUS.at, 2)
    lose({ reason: 'unknown', message: 'reset' })
    await expect.poll(() => Atomics.load(status, STATUS.lost)).toBe(1)
    program.record(OP.device, [])
    await program.drained()
    expect(Atomics.load(status, STATUS.lost)).toBe(0)
    expect(program.dead).toBe(false)
    program.connection.close()
  })
})
