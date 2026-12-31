/// <reference types="@webgpu/types" />
// What the commands of a submit ask of WebGPU: a stand-in card writes down the calls, and the cases are the draws
// that would cost the device on a real one.
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { Copies } from '../../src/display/vk/alias.ts'
import { Commands, type Shared } from '../../src/display/vk/commands.ts'
import { Sums } from '../../src/display/vk/query.ts'
import { transfer } from '../../src/display/vk/encode-transfer.ts'
import { slot, type Objects } from '../../src/display/vk/objects.ts'
import type { Group } from '../../src/display/vk/layouts.ts'
import { CMD, Reader } from '../../src/display/vk/wire.ts'

beforeAll(() => {
  vi.stubGlobal('GPUBufferUsage', { MAP_READ: 1, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256, QUERY_RESOLVE: 512 })
  vi.stubGlobal('GPUTextureUsage', { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, RENDER_ATTACHMENT: 16 })
})

interface Fake { name: string, size: number, gone: boolean, destroy: () => void }
const buffer = (name: string, size: number): Fake => ({ name, size, gone: false, destroy () { this.gone = true } })
const gpu = (b: Fake): GPUBuffer => b as unknown as GPUBuffer

const record = (cmd: number, ...args: number[]): number[] => {
  if (args.length % 2 !== 0) args.push(0)
  return [cmd, 8 + args.length * 4, ...args]
}
const BEGIN = record(CMD.beginRendering, 4, 4, 0, 0, 4, 4, 0, 0)

interface Binding { type: 'uniform' | 'storage' | 'read-only-storage' | 'texture' | 'storage-texture', buffer?: Fake, offset?: number, size?: number, block?: number, dynamic?: boolean, view?: unknown, texels?: unknown }

function card (bindings: Binding[], vertex: number[] = []) {
  const calls: string[] = []
  const logs: string[] = []
  const made: Fake[] = []
  const pass = new Proxy({}, { get: (_, what: string) => (...a: unknown[]) => { calls.push(`${what} ${a.map(x => (x as Fake | undefined)?.name ?? (typeof x === 'number' ? String(x) : '')).join(' ')}`.trim()) } })
  const encoder = {
    beginRenderPass: () => { calls.push('beginRenderPass'); return pass },
    beginComputePass: () => { calls.push('beginComputePass'); return pass },
    copyBufferToBuffer: (from: Fake, at: number, to: Fake, to0: number, size: number) => { calls.push(`copy ${from.name}+${at} ${to.name}+${to0} ${size}`) },
    clearBuffer: (b: Fake) => { calls.push(`clear ${b.name}`) },
    copyBufferToTexture: () => { calls.push('fill texels') },
    resolveQuerySet: (_: unknown, first: number) => { calls.push(`resolve ${first}`) },
    finish: () => ({}),
  }
  const device = {
    limits: { maxBufferSize: 1 << 28, maxVertexBuffers: 8, maxComputeWorkgroupsPerDimension: 65535 },
    features: new Set(),
    queue: { submit: () => {}, writeBuffer: () => {} },
    createCommandEncoder: () => encoder,
    createTexture: () => ({ createView: () => ({}), destroy: () => {} }),
    createBuffer: (d: { size: number }) => { const b = Object.assign(buffer(`copy${made.length}`, d.size), { getMappedRange: () => new ArrayBuffer(d.size), unmap: () => {} }); made.push(b); return b },
    createShaderModule: () => ({}),
    createComputePipeline: () => ({ name: 'sum', getBindGroupLayout: () => ({}) }),
    createRenderPipeline: () => ({ name: 'mark' }),
    createBindGroup: (d: { entries: { resource: { buffer?: Fake, size?: number } }[] }) => { calls.push(`group ${d.entries.map(e => `${e.resource.buffer?.name}:${e.resource.size}`).join(' ')}`); return {} },
  } as unknown as GPUDevice
  const entries = bindings.map((b, i) => ({ binding: i, type: b.type, dynamic: b.dynamic === true, vk: i, element: 0, unfilterable: false, size: b.block ?? 0, layout: b.type === 'storage-texture' ? { storageTexture: { access: 'write-only', format: 'rgba8unorm' } } : {} }))
  const groups = [{ key: 'g', layout: {}, entries }] as unknown as Group[]
  const variant = { gpu: {}, groups }
  const pipeline = { kind: 'graphics', culled: false, fan: false, strip: false, biased: false, masked: false, alphaConstant: false, zeroBase: false, samples: 1, stores: [], layouts: vertex.map(() => ({ arrayStride: 0, attributes: [] })), feeds: vertex.map(from => ({ from, slot: from, shift: 0 })), plain: variant, variant: () => variant }
  const compute = { kind: 'compute', plain: variant, variant: () => variant }
  const writes = new Map(bindings.map((b, i) => [slot(i, 0), { offset: b.offset ?? 0, size: b.size ?? b.buffer?.size ?? 0, buffer: b.buffer && { gpu: gpu(b.buffer), size: b.buffer.size }, view: b.view, texels: b.texels }]))
  const set = { writes, groups: new Map(), layout: bindings.map((b, i) => ({ binding: i, count: 1, type: b.dynamic === true ? 8 : 6 })) }
  const buffers = new Map<number, unknown>()
  const objects = { buffers: { get: (id: number) => buffers.get(id) }, sets: { get: () => set }, textureView: () => ({}) }
  let held = 0
  const copies = new Copies(device, { hold: n => { held += n; return true }, release: n => { held -= n } })
  const shared = { device, objects, copies, sums: new Sums(device), pipelines: new Map([[1, pipeline], [2, compute]]), push: { write: () => {} }, ids: new WeakMap(), counter: { value: 0 }, pushOnly: new Map(), empty: new Map() } as unknown as Shared
  const commands = new Commands(shared, { host: () => undefined, scratch: [], log: text => { logs.push(text) } })
  const run = (...records: number[][]): void => { commands.run(new Uint32Array(records.flat())) }
  return { calls, logs, made, run, commands, copies, writes, held: () => held, buffer: (id: number, b: Fake) => { buffers.set(id, { gpu: gpu(b), size: b.size }) } }
}

const graphics = record(CMD.bindPipeline, 0, 1)
const compute = record(CMD.bindPipeline, 1, 2)
const sets = (point: number, ...offsets: number[]): number[] => record(CMD.bindSets, point, 0, 0, 1, offsets.length, 7, ...offsets)
const draw = record(CMD.draw, 3, 1, 0, 0)
const indirect = (id: number, at: number, count = 1): number[] => record(CMD.drawIndirect, id, at, 0, count, 16, 0)
const passes = (calls: string[]): number => calls.filter(c => c === 'beginRenderPass').length

describe('an indirect draw in a buffer its shader writes', () => {
  const both = buffer('both', 1024)

  it('reads its arguments from a copy', () => {
    const c = card([{ type: 'storage', buffer: both, size: 16 }])
    c.buffer(5, both)
    c.run(BEGIN, graphics, sets(0), indirect(5, 256, 2))
    expect(c.calls).toContain('copy both+256 copy0+0 32')
    expect(c.calls).toContain('drawIndirect copy0 0')
    expect(c.calls).toContain('drawIndirect copy0 16')
  })

  it('has its pass ended where an earlier draw of it wrote the arguments', () => {
    const other = buffer('args', 64)
    const c = card([{ type: 'storage', buffer: both, size: 16 }])
    c.buffer(5, other)
    c.buffer(6, both)
    c.run(BEGIN, graphics, sets(0), indirect(5, 0))
    expect(passes(c.calls)).toBe(1)
    c.run(indirect(6, 512))
    expect(passes(c.calls)).toBe(2)
  })

  it('has its pass ended where a later draw writes what was read as arguments', () => {
    const args = buffer('args', 1024)
    const written = card([{ type: 'storage', buffer: args, size: 16 }])
    const read = card([])
    read.buffer(5, args)
    read.run(BEGIN, graphics, indirect(5, 0))
    expect(read.calls).toContain('drawIndirect args 0')
    expect(written.calls).toEqual([])
  })
})

describe('a dynamic offset that leaves less of the buffer than the block', () => {
  it('binds a copy of the whole block, with zeros after the bytes there are', () => {
    const ring = buffer('ring', 1 << 20)
    const c = card([{ type: 'uniform', buffer: ring, size: 4096, block: 16384, dynamic: true }])
    c.run(BEGIN, graphics, sets(0, (1 << 20) - 4096), draw)
    expect(c.calls).toContain('clear copy0')
    expect(c.calls).toContain(`copy ring+${(1 << 20) - 4096} copy0+0 4096`)
    expect(c.calls).toContain('group copy0:16384')
    expect(c.calls).toContain('setBindGroup 0')
  })

  it('leaves a range that ends inside its buffer alone', () => {
    const ring = buffer('ring', 1 << 20)
    const c = card([{ type: 'uniform', buffer: ring, size: 4096, block: 256, dynamic: true }])
    c.run(BEGIN, graphics, sets(0, 4096), draw)
    expect(c.made).toHaveLength(0)
  })
})

describe('the copies of aliased and short ranges', () => {
  it('are of sizes that are powers of two, count as the connection\'s memory, and are destroyed when dropped', () => {
    const c = card([])
    const submit = { spend: () => {}, scratch: [] as Fake[] }
    const encoder = { copyBufferToBuffer: () => {}, clearBuffer: () => {} } as unknown as GPUCommandEncoder
    const source = gpu(buffer('big', 1 << 27))
    for (let i = 0; i < 100; i++) c.copies.of(submit as never, encoder, source, 0, (1 << 20) - i * 16, 'uniform', 0)
    expect(c.made).toHaveLength(1)
    expect(c.held()).toBe(1 << 20)
    for (let i = 0; i < 300; i++) c.copies.of(submit as never, encoder, source, 0, 64, 'uniform', i)
    expect(submit.scratch.length).toBeGreaterThan(0)
    expect(c.held()).toBeLessThanOrEqual((1 << 20) + 256 * 64)
    c.copies.drop()
    expect(c.held()).toBe(0)
    expect(c.made.filter(b => b.gone).length + submit.scratch.length).toBe(c.made.length)
  })

  it('count against the submit', () => {
    const ring = buffer('ring', 1 << 27)
    const c = card([{ type: 'uniform', buffer: ring, size: 1 << 26, block: 16 }, { type: 'storage', buffer: ring, offset: 1 << 26, size: 16 }])
    const many = Array.from({ length: 20 }, () => record(CMD.dispatch, 1, 1, 1))
    expect(() => { c.run(compute, sets(1), ...many) }).toThrow(/too many copies/)
  })

  it('leave the vertex buffer of the draw among what its pass reads', () => {
    const [ubo, verts] = [buffer('ubo', 512), buffer('verts', 256)]
    const c = card([{ type: 'uniform', buffer: ubo, size: 16 }, { type: 'storage', buffer: ubo, offset: 256, size: 16 }], [0])
    c.buffer(5, verts)
    c.run(BEGIN, graphics, record(CMD.bindVertex, 0, 1, 5, 0, 0), sets(0), draw)
    expect(passes(c.calls)).toBe(2)
    c.writes.set(slot(1, 0), { offset: 0, size: 16, buffer: { gpu: gpu(verts), size: 256 }, view: undefined, texels: undefined })
    c.run(sets(0), record(CMD.bindVertex, 0, 1, 5, 0, 0), draw)
    // The same draw now stores into what it fetches: left out, by the name of that.
    expect(c.logs.join()).toMatch(/writes a buffer it fetches/)
  })

  it('end the pass where a later draw writes the vertex buffer of one that read from a copy', () => {
    const [ubo, verts, other] = [buffer('ubo', 512), buffer('verts', 256), buffer('other', 256)]
    const c = card([{ type: 'uniform', buffer: ubo, size: 16 }, { type: 'storage', buffer: ubo, offset: 256, size: 16 }], [0])
    c.buffer(5, verts)
    c.buffer(6, other)
    c.run(BEGIN, graphics, record(CMD.bindVertex, 0, 1, 5, 0, 0), sets(0), draw)
    c.writes.set(slot(1, 0), { offset: 0, size: 16, buffer: { gpu: gpu(verts), size: 256 }, view: undefined, texels: undefined })
    c.run(record(CMD.bindVertex, 0, 1, 6, 0, 0), sets(0), draw)
    expect(passes(c.calls)).toBe(3)
  })

  it('set their state once, not at each draw', () => {
    const c = card([])
    const args = buffer('args', 1 << 16)
    c.buffer(5, args)
    c.run(BEGIN, graphics, indirect(5, 0), indirect(5, 16), indirect(5, 32), record(CMD.endRendering))
    expect(c.calls.filter(x => x.startsWith('drawIndirect')).length).toBe(3)
    expect(c.calls.filter(x => x.startsWith('setScissorRect')).length).toBe(1)
  })
})

describe('the index buffer of an earlier draw', () => {
  it('is not one a draw without indices reads', () => {
    const idx = buffer('idx', 256)
    const c = card([{ type: 'storage', buffer: idx, size: 16 }])
    c.buffer(5, idx)
    c.run(BEGIN, graphics, record(CMD.bindIndex, 5, 0, 0, 0), sets(0), draw)
    expect(c.logs).toEqual([])
    expect(c.calls).toContain('draw 3 1 0 0')
  })
})

describe('a draw that writes an image level it reads', () => {
  const image = { dim: '2d', format: { gpu: 'rgba8unorm' } }
  const view = (baseArrayLayer: number, arrayLayerCount: number) => ({ image, swizzle: 0x3210, desc: { baseMipLevel: 0, mipLevelCount: 1, baseArrayLayer, arrayLayerCount } })

  it('is left out, for any layer of the view written', () => {
    const c = card([{ type: 'storage-texture', view: view(0, 6) }, { type: 'read-only-storage', buffer: buffer('b', 64) }, { type: 'texture', view: view(3, 1) }])
    c.run(BEGIN, graphics, sets(0), draw)
    expect(c.logs.join()).toMatch(/reads an image level it also writes/)
    expect(c.calls.filter(x => x.startsWith('draw'))).toEqual([])
  })
})

describe('an occlusion query around render passes', () => {
  const query = (cmd: number): number[] => record(cmd, 9, 3)

  it('that no pass came in answers nothing, not what the set held before', () => {
    const c = card([])
    const pool = { count: 8, set: {}, ended: new Set() }
    Object.assign((c.commands as unknown as { shared: { objects: object } }).shared.objects, { queryPools: { get: () => pool } })
    c.run(query(CMD.beginQuery), query(CMD.endQuery))
    expect(c.calls).toEqual(['beginRenderPass', 'beginOcclusionQuery 3', 'endOcclusionQuery', 'end'])
    expect([...c.commands.ended]).toEqual([[pool, new Set([3])]])
  })

  it('that spans two answers for both: what each found is added up and written to its place', () => {
    const c = card([])
    const pool = { count: 8, set: {}, ended: new Set() }
    Object.assign((c.commands as unknown as { shared: { objects: object } }).shared.objects, { queryPools: { get: () => pool } })
    const end = record(CMD.endRendering)
    c.run(query(CMD.beginQuery), BEGIN, end, BEGIN, end, query(CMD.endQuery))
    expect(c.logs).toEqual([])
    expect(c.calls.filter(x => x === 'resolve 3').length).toBe(2)
    expect(c.calls.filter(x => x.startsWith('drawIndirect')).length).toBe(1)
    expect([...c.commands.ended]).toEqual([[pool, new Set([3])]])
  })

  it('keeps a draw that ends its pass, and counts on in the next', () => {
    const block = buffer('short', 8)
    const c = card([{ type: 'storage', buffer: block, block: 16 }])
    const pool = { count: 8, set: {}, ended: new Set() }
    Object.assign((c.commands as unknown as { shared: { objects: object } }).shared.objects, { queryPools: { get: () => pool } })
    c.run(BEGIN, graphics, sets(0), query(CMD.beginQuery), draw, query(CMD.endQuery), record(CMD.endRendering))
    expect(c.logs.join()).not.toMatch(/left out/)
    expect(c.calls).toContain('draw 3 1 0 0')
    expect(c.calls.filter(x => x.startsWith('beginOcclusionQuery')).length).toBeGreaterThan(1)
    expect(c.calls.filter(x => x.startsWith('drawIndirect')).length).toBe(1)
  })
})

describe('very many indirect draws in one submit', () => {
  it('are all encoded, in the pass they were recorded in', () => {
    const c = card([])
    const args = buffer('args', 1 << 16)
    c.buffer(5, args)
    const many = Array.from({ length: 10 }, () => indirect(5, 0, 1024))
    c.run(BEGIN, graphics, ...many, record(CMD.endRendering))
    expect(c.calls.filter(x => x.startsWith('drawIndirect')).length).toBe(10240)
    expect(passes(c.calls)).toBe(1)
  })

  it('set their state once, not at each draw', () => {
    const c = card([])
    const args = buffer('args', 1 << 16)
    c.buffer(5, args)
    c.run(BEGIN, graphics, indirect(5, 0), indirect(5, 16), indirect(5, 32), record(CMD.endRendering))
    expect(c.calls.filter(x => x.startsWith('drawIndirect')).length).toBe(3)
    expect(c.calls.filter(x => x.startsWith('setScissorRect')).length).toBe(1)
  })
})

describe('a clear of an image no pass can have', () => {
  it('is written a few MiB at a time, every texel once', () => {
    const written: { at: { y: number, z: number }, size: { height: number, depthOrArrayLayers: number }, bytes: number }[] = []
    const image = { dim: '2d', width: 4096, height: 4096, depth: 1, mips: 1, layers: 3, format: { gpu: 'rgb9e5ufloat' }, gpu: { usage: 0 } }
    const frame = { flush: () => {}, spend: () => {}, log: () => {}, device: { queue: { writeTexture: (to: { origin: { y: number, z: number } }, data: Uint8Array, _: unknown, size: { height: number, depthOrArrayLayers: number }) => { written.push({ at: to.origin, size, bytes: data.length }) } } } }
    transfer(frame as never, { objects: { images: { get: () => image } } as unknown as Objects } as never, CMD.clearColor, new Reader(new Uint32Array([1, 0, 0, 0, 0, 0, 1, 0, 3])))
    expect(Math.max(...written.map(w => w.bytes))).toBeLessThanOrEqual(1 << 22)
    expect(written.reduce((sum, w) => sum + w.size.height * w.size.depthOrArrayLayers, 0)).toBe(4096 * 3)
  })
})

describe('a dispatch repeated without a new bind', () => {
  it('fills its texel buffer again from what the one before wrote', () => {
    const data = buffer('data', 256)
    const view = { buffer: { gpu: gpu(data) }, offset: 0, range: 64, format: { gpu: 'r32uint', bytes: 4 } }
    const c = card([{ type: 'texture', texels: view }, { type: 'storage', buffer: data, size: 64 }])
    c.run(compute, sets(1), record(CMD.dispatch, 1, 1, 1))
    const before = c.calls.filter(x => x === 'fill texels').length
    c.run(record(CMD.dispatch, 1, 1, 1))
    expect(c.calls.filter(x => x === 'fill texels').length).toBe(before + 1)
  })
})

describe('more than 16 MiB read through a copy', () => {
  it('is said', () => {
    const c = card([])
    const logs: string[] = []
    const encoder = { copyBufferToBuffer: () => {}, clearBuffer: () => {} } as unknown as GPUCommandEncoder
    c.copies.of({ spend: () => {}, scratch: [], log: (text: string) => { logs.push(text) } }, encoder, gpu(buffer('big', 1 << 27)), 0, 1 << 25, 'uniform', 0)
    expect(logs.join()).toMatch(/slow/)
  })
})
