/// <reference types="@webgpu/types" />
// A computer with two graphics cards, where the browser composes on one of them: the other answers for
// everything and loses its device at the first frame.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { choose, deviceOf, tryAll, type Chooser } from '../../src/display/vk/choose.ts'
import { believed, memoryKeep, type Keep } from '../../src/display/vk/keep.ts'
import { VkConnection } from '../../src/display/vk/index.ts'
import { OP, RING, STATUS } from '../../src/display/vk/wire.ts'
import { translatorOf, TRANSLATOR_VERSION } from '../../src/display/vk/naga.ts'
import { readFileSync } from 'node:fs'
import { frameThrough, type Take } from '../../src/display/vk/frame.ts'
import { gpuSockets, type DecoderWorker } from '../../src/display/gpu.ts'
import type { FromDecoder, ToDecoder } from '../../src/display/decoder/protocol.ts'

interface Kind { vendor: string, breaks?: boolean, /** The frame reaches WebGL empty. */ black?: boolean }
type Lose = (info: { reason: string, message: string }) => void

/** The device behind the last canvas drawn to, for what the stand-in WebGL then reads. */
let drawn: Kind | undefined
const made: { kind: Kind, destroyed: boolean, lose: Lose }[] = []

function fakeDevice (kind: Kind): GPUDevice {
  let lose: Lose = () => {}
  const lost = new Promise<{ reason: string, message: string }>(resolve => { lose = resolve })
  const record = { kind, destroyed: false, lose }
  made.push(record)
  const nothing = (): void => {}
  return {
    kind,
    lost,
    limits: { maxTextureDimension2D: 8192, maxVertexBuffers: 8 },
    features: new Set(),
    destroy: () => { record.destroyed = true },
    pushErrorScope: nothing,
    popErrorScope: async () => null,
    addEventListener: nothing,
    createBuffer: () => ({ destroy: nothing, getMappedRange: () => new ArrayBuffer(1 << 20), unmap: nothing }),
    createTexture: () => ({ createView: nothing, destroy: nothing }),
    createSampler: nothing,
    createBindGroupLayout: nothing,
    createPipelineLayout: nothing,
    createShaderModule: nothing,
    createRenderPipeline: nothing,
    createComputePipeline: nothing,
    createBindGroup: nothing,
    createCommandEncoder: () => ({ beginRenderPass: () => ({ end: nothing }), finish: () => ({ device: kind }) }),
    queue: {
      submit: () => {
        drawn = kind
        if (kind.breaks === true) lose({ reason: 'unknown', message: 'vkAllocateMemory failed with VK_ERROR_OUT_OF_DEVICE_MEMORY' })
      },
      onSubmittedWorkDone: async () => {},
      writeBuffer: nothing,
    },
  } as unknown as GPUDevice
}

const asked: string[] = []
/** `of` answers for '', 'low-power' and 'high-performance'. */
function fakeGpu (of: Record<string, Kind | undefined>): GPU {
  return {
    requestAdapter: async (options?: GPURequestAdapterOptions) => {
      const preference = options?.powerPreference ?? ''
      asked.push(preference)
      const kind = of[preference]
      if (kind === undefined) return null
      return { info: { vendor: kind.vendor, architecture: '', device: '', description: '' }, features: new Set(), limits: {}, requestDevice: async () => fakeDevice(kind) }
    },
  } as unknown as GPU
}

beforeAll(() => {
  const flags = new Proxy({}, { get: () => 1 })
  for (const name of ['GPUBufferUsage', 'GPUTextureUsage', 'GPUShaderStage', 'GPUMapMode']) vi.stubGlobal(name, flags)
  vi.stubGlobal('OffscreenCanvas', class {
    getContext (type: string): unknown {
      if (type === 'webgpu') return { configure: () => {}, unconfigure: () => {}, getCurrentTexture: () => ({ createView: () => ({}) }) }
      const gl: Record<string | symbol, unknown> = {
        readPixels: (...args: unknown[]) => { (args[6] as Uint8Array).set(drawn?.black === true || drawn?.breaks === true ? [0, 0, 0, 0] : [0, 255, 255, 255]) },
        getExtension: () => null,
      }
      return new Proxy(gl, { get: (t, key) => key in t ? t[key] : () => ({}) })
    }

    transferToImageBitmap (): unknown { return { close: () => {} } }
  })
})
afterAll(() => { vi.unstubAllGlobals() })

const intel: Kind = { vendor: 'intel' }
const nvidia: Kind = { vendor: 'nvidia' }
const broken: Kind = { vendor: 'nvidia', breaks: true }
const chooser = (of: Record<string, Kind | undefined>, keep: Keep = memoryKeep()): Chooser => ({ gpu: fakeGpu(of), keep })
const vendors = (cards: { id: string }[]): string[] => cards.map(c => c.id.split('/')[0] as string)

describe('the card a program gets', () => {
  it('is the one whose frames arrive, where the default loses its device', async () => {
    const keep = memoryKeep()
    const { cards } = await choose(chooser({ '': broken, 'low-power': intel, 'high-performance': broken }, keep))
    expect(vendors(cards)).toEqual(['intel'])
    expect(cards[0]?.preference).toBe('low-power')
    expect(await keep.read()).toEqual([{ preference: 'low-power', id: 'intel///', discrete: false }])
  })

  it('is kept: the next visit loses no device to find it', async () => {
    const keep = memoryKeep()
    const of = { '': broken, 'low-power': intel, 'high-performance': broken }
    await choose(chooser(of, keep))
    made.length = 0
    asked.length = 0
    const { cards } = await choose(chooser(of, keep))
    expect(vendors(cards)).toEqual(['intel'])
    expect(asked).toEqual(['low-power'])
    expect(made).toHaveLength(0)
  })

  it('is tried anew where the kept preference answers with another card', async () => {
    const keep = memoryKeep()
    await choose(chooser({ '': intel, 'low-power': intel, 'high-performance': intel }, keep))
    const { cards } = await choose(chooser({ '': nvidia, 'low-power': nvidia, 'high-performance': nvidia }, keep))
    expect(vendors(cards)).toEqual(['nvidia'])
    expect(made.some(d => d.kind === nvidia)).toBe(true)
  })

  it('costs one device where the computer has one card, and that device is the program\'s', async () => {
    made.length = 0
    const gpu = fakeGpu({ '': intel, 'low-power': intel, 'high-performance': intel })
    const { cards } = await choose({ gpu, keep: memoryKeep() })
    const device = await deviceOf(gpu, cards[0] as NonNullable<typeof cards[0]>)
    expect(made).toHaveLength(1)
    expect((device as unknown as { kind: Kind }).kind).toBe(intel)
    expect(made[0]?.destroyed).toBe(false)
  })

  it('is one of two where both hold, the card of its own marked', async () => {
    const { cards } = await choose(chooser({ '': intel, 'low-power': intel, 'high-performance': nvidia }))
    expect(vendors(cards)).toEqual(['intel', 'nvidia'])
    expect(cards.map(c => c.discrete)).toEqual([false, true])
  })

  it('is the default first, also where that is the card of its own', async () => {
    const { cards } = await choose(chooser({ '': nvidia, 'low-power': intel, 'high-performance': nvidia }))
    expect(vendors(cards)).toEqual(['nvidia', 'intel'])
    expect(cards.map(c => c.discrete)).toEqual([true, false])
  })

  it('is none where no frame arrives, in one line that says why', async () => {
    const black: Kind = { vendor: 'intel', black: true }
    const { cards, why } = await choose(chooser({ '': broken, 'low-power': black, 'high-performance': broken }))
    expect(cards).toEqual([])
    expect(why).toContain('default: the device was lost: vkAllocateMemory')
    expect(why).toContain('low-power: the picture did not arrive in WebGL')
    expect(why).not.toContain('\n')
  })

  it('is none where there is no adapter', async () => {
    const { cards, why } = await tryAll(chooser({}))
    expect(cards).toEqual([])
    expect(why).toContain('no WebGPU adapter')
    expect(why).not.toContain('not granted')
  })

  it('is not taken from a store that holds something else', () => {
    for (const bad of [null, 1, [], [{}], [{ preference: 'fast', id: '', discrete: false }], [1, 2, 3]]) expect(believed(bad)).toBeUndefined()
  })
})

class Program {
  readonly memory = new WebAssembly.Memory({ initial: 64, maximum: 64, shared: true })
  readonly head = new Int32Array(this.memory.buffer, 0, RING.headerBytes / 4)
  private readonly data = new Uint32Array(this.memory.buffer, RING.dataAt, RING.bytes / 4)
  private written = 0
  readonly said: string[] = []
  readonly connection: VkConnection

  constructor (gpu: GPU, keep: Keep) {
    this.head.set([RING.magic, RING.version, RING.apiVk, RING.bytes, 0])
    this.connection = new VkConnection({ memory: this.memory, address: 0, conn: 1, gpu, keep, translator: async () => { throw new Error('none') }, frames: { set: () => {} }, log: t => { this.said.push(t) } })
  }

  /** A record, and where it was a call, the words of its answer. */
  async call (op: number, words: number[], timeout = 1000): Promise<Uint32Array> {
    const bytes = (8 + words.length * 4 + 7) & ~7
    this.data.set([op, bytes, ...words], this.written / 4)
    this.written += bytes
    Atomics.store(this.head, RING.head / 4, this.written)
    Atomics.notify(this.head, RING.head / 4)
    await expect.poll(() => Atomics.load(this.head, RING.tail / 4), { timeout }).toBe(this.written)
    return new Uint32Array(this.memory.buffer, RING.replyAt, 64)
  }
}

describe('a program on a computer with two cards', () => {
  it('asks each card what it can, and names the one it makes its device on', async () => {
    const program = new Program(fakeGpu({ '': intel, 'low-power': intel, 'high-performance': nvidia }), memoryKeep())
    expect([...(await program.call(OP.hello, [0])).subarray(57, 59)]).toEqual([2, 0])
    expect([...(await program.call(OP.hello, [1])).subarray(57, 59)]).toEqual([2, 1])
    made.length = 0
    await program.call(OP.device, [1, 1])
    expect(made.map(d => d.kind)).toEqual([nvidia])
    program.connection.close()
  })

  it('that lost its device gets one by the same choice, made again', async () => {
    const of: Record<string, Kind | undefined> = { '': { vendor: 'nvidia' }, 'low-power': intel, 'high-performance': undefined }
    const keep = memoryKeep()
    const program = new Program(fakeGpu(of), keep)
    await program.call(OP.hello, [0])
    await program.call(OP.device, [1, 0])
    const status = new Int32Array(program.memory.buffer, STATUS.at, 2)
    // The default's card stops drawing for good, as one taken from the browser does.
    const first = of[''] as Kind
    first.breaks = true
    made.at(-1)?.lose({ reason: 'unknown', message: 'reset' })
    await expect.poll(() => Atomics.load(status, STATUS.lost)).toBe(1)
    expect(await keep.read()).toBeUndefined()
    await program.call(OP.device, [2, 0])
    expect(Atomics.load(status, STATUS.lost)).toBe(0)
    expect(await keep.read()).toEqual([{ preference: 'low-power', id: 'intel///', discrete: false }])
    program.connection.close()
  })
})

describe('a graphics process that is not there yet', () => {
  /** Answers nothing for the first `rounds` rounds of asking, three asks each, then as `gpu` does. */
  const late = (gpu: GPU, rounds: number): { gpu: GPU, asks: () => number } => {
    let asks = 0
    return { gpu: { requestAdapter: async (o?: GPURequestAdapterOptions) => ++asks <= rounds * 3 ? null : await gpu.requestAdapter(o) } as GPU, asks: () => asks }
  }

  it('is asked again, and the program gets its device', async () => {
    const card = late(fakeGpu({ '': intel, 'low-power': intel, 'high-performance': intel }), 2)
    const started = performance.now()
    const program = new Program(card.gpu, memoryKeep())
    const hello = await program.call(OP.hello, [0], 10_000)
    expect(hello[0]).toBe(0)
    expect(performance.now() - started).toBeGreaterThanOrEqual(1200)
    expect((await program.call(OP.device, [1, 0]))[0]).toBe(0)
    program.connection.close()
  })

  it('is none after the last wait, and a later device is asked for once', async () => {
    const card = late(fakeGpu({}), 0)
    const program = new Program(card.gpu, memoryKeep())
    expect((await program.call(OP.hello, [0], 10_000))[0]).toBe(1)
    expect(card.asks()).toBe(12)
    expect((await program.call(OP.device, [1, 0]))[0]).not.toBe(0)
    expect(card.asks()).toBeLessThanOrEqual(21)
    program.connection.close()
  }, 20_000)
})

describe('the translator', () => {
  const module = (version?: number): WebAssembly.Instance => ({ exports: version === undefined ? {} : { vk_version: () => version } }) as unknown as WebAssembly.Instance

  it('of another build is refused in one line', () => {
    for (const version of [undefined, TRANSLATOR_VERSION + 1]) expect(() => translatorOf(module(version))).toThrow(`this decoder needs ${TRANSLATOR_VERSION}`)
    expect(() => translatorOf(module(TRANSLATOR_VERSION))).not.toThrow()
  })

  it('tells the version the decoder asks for', () => {
    expect(readFileSync(new URL('../../gpu/vk/naga/src/lib.rs', import.meta.url), 'utf8')).toContain(`pub const VERSION: u32 = ${TRANSLATOR_VERSION};`)
  })
})

describe('the frame of a probe', () => {
  const tried = async (take: Take): Promise<string | undefined> => await frameThrough(fakeDevice(intel), take)

  it('counts by what the composing context says of it', async () => {
    drawn = undefined
    expect(await tried(async () => true)).toBeUndefined()
    expect(await tried(async () => undefined)).toBeUndefined()
    expect(await tried(async () => false)).toBe('the picture did not arrive in WebGL')
  })

  it('goes from the decoder to the display and is answered there', async () => {
    const sent: ToDecoder[] = []
    const workers: DecoderWorker[] = []
    const took: ImageBitmap[] = []
    const gpu = gpuSockets({
      frames: { set: () => {}, watch: () => () => {} }, log: () => {}, workerUrl: '', translatorUrl: '',
      takes: bitmap => { took.push(bitmap); return false },
      spawn: () => {
        const worker: DecoderWorker = { onmessage: null, onerror: null, postMessage: m => { sent.push(m) }, terminate: () => {} }
        workers.push(worker)
        return worker
      },
    })
    const port = new MessageChannel()
    gpu.connect(port.port1, 1)
    port.port2.postMessage({ type: 'open', connection: 1, pid: 1 })
    await expect.poll(() => sent.length).toBeGreaterThan(1)
    expect(sent[0]).toMatchObject({ type: 'start', takes: true })
    let closed = false
    const bitmap = { close: () => { closed = true } } as ImageBitmap
    workers[0]?.onmessage?.({ data: { type: 'probe', id: 7, bitmap } } as MessageEvent<FromDecoder>)
    expect(sent.at(-1)).toEqual({ type: 'probed', id: 7, arrived: false })
    expect([took.length, closed]).toEqual([1, true])
    gpu.close()
    port.port2.close()
  })
})

describe('a program that ends without a device', () => {
  it('gives back the one its card was tried with', async () => {
    const program = new Program(fakeGpu({ '': intel, 'low-power': intel, 'high-performance': intel }), memoryKeep())
    made.length = 0
    await program.call(OP.hello, [0])
    program.connection.close()
    expect(made.map(d => d.destroyed)).toEqual([true])
  })
})
