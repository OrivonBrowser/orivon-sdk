// The commands of the command buffers of one submit, encoded for WebGPU. State that Vulkan keeps apart
// from its passes is kept here and applied at the draw that needs it.

import { bind, dynamicsOf, texturesOf, type Binder, type Bound } from './bind.ts'
import { Clearer, type Target } from './clear.ts'
import { transfer, type Tools } from './encode-transfer.ts'
import type { Fans } from './fan.ts'
import { cut, held } from './fits.ts'
import { PUSH_SLOT } from './layouts.ts'
import type { Buffer, Objects, QueryPool } from './objects.ts'
import { readPass, type Area } from './pass.ts'
import { NOTHING, type ComputePipeline, type GraphicsPipeline, type Made, type Pipeline } from './pipelines.ts'
import type { Frame } from './transfer.ts'
import { CMD, fail, must, PUSH_BYTES, Reader } from './wire.ts'

interface Point { pipeline: Pipeline | undefined, sets: (Bound | undefined)[], dirty: boolean }

/** The most one submit may ask for of what Frame.spend counts: a second or so of this Worker, a GiB of buffers. */
const WORK = 1 << 20

/** Push constants of one submit: each change takes a slot of a buffer written once, before the submit. */
export class PushRing {
  private readonly chunks: { gpu: GPUBuffer, data: Uint8Array<ArrayBuffer> }[] = []
  private readonly device: GPUDevice
  private used = 0

  constructor (device: GPUDevice) {
    this.device = device
  }

  put (data: Uint8Array): { gpu: GPUBuffer, offset: number } {
    const per = 256
    const at = this.used++
    let chunk = this.chunks[Math.floor(at / per)]
    if (chunk === undefined) {
      if (this.chunks.length >= 256) fail('too many push constant changes in one submit')
      chunk = { gpu: this.device.createBuffer({ size: per * PUSH_SLOT, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }), data: new Uint8Array(per * PUSH_SLOT) }
      this.chunks.push(chunk)
    }
    const offset = (at % per) * PUSH_SLOT
    chunk.data.set(data, offset)
    return { gpu: chunk.gpu, offset }
  }

  /** Sends what was put, and starts again. A queue write waits its turn behind what was submitted before. */
  write (): void {
    for (let i = 0; i * 256 < this.used; i++) {
      const chunk = must(this.chunks[i], 'push chunk')
      this.device.queue.writeBuffer(chunk.gpu, 0, chunk.data, 0, Math.min(256, this.used - i * 256) * PUSH_SLOT)
    }
    this.used = 0
  }
}

export interface Shared extends Tools { device: GPUDevice, objects: Objects, pipelines: Map<number, Pipeline>, push: PushRing, ids: WeakMap<GPUBuffer, number>, counter: { value: number }, pushOnly: Map<string, GPUBindGroup>, clearer: Clearer, fans: Fans, empty: Map<GPUBindGroupLayout, GPUBindGroup> }

export class Commands {
  private command: GPUCommandEncoder | undefined
  private render: GPURenderPassEncoder | undefined
  private compute: GPUComputePassEncoder | undefined
  private width = 0
  private height = 0
  private area: Area = { x: 0, y: 0, width: 0, height: 0 }
  private readonly graphicsPoint: Point = { pipeline: undefined, sets: [], dirty: true }
  private readonly computePoint: Point = { pipeline: undefined, sets: [], dirty: true }
  private readonly vertex = new Map<number, { buffer: Buffer, offset: number }>()
  private index: { buffer: Buffer, offset: number, format: GPUIndexFormat } | undefined
  private viewport: number[] | undefined
  private scissor: number[] | undefined
  private blend: number[] = [0, 0, 0, 0]
  private reference = 0
  private bias: number[] | undefined
  private masks: number[] | undefined
  private readonly pushData = new Uint8Array(PUSH_BYTES)
  private pushAt: { gpu: GPUBuffer, offset: number } | undefined
  private current: Made<GPURenderPipeline> | undefined
  /** What the index format of a strip was when `current` was chosen: an indexed draw may follow one that is not. */
  private strip: GPUIndexFormat | undefined
  /** Indirect draws, queries and fan indices of this submit: a few words of a record can ask for many. */
  private indirect = 0
  private fanned = 0
  private target: Target = { colors: [], depth: undefined, samples: 1 }
  private readonly shared: Shared
  readonly frame: Frame
  private readonly binder: Binder
  /** The occlusion queries ended in this submit, for the queue to read. */
  readonly ended: { pool: QueryPool, query: number }[] = []
  private passQueries: QueryPool | undefined
  private querying = false
  /** The lists of the indexed fans of the pass, by where their draw stands in the stream. */
  private lists = new Map<number, GPUBuffer>()
  private at = 0
  /** The samples of the first draw of the pass: a pass with no attachment says none of its own. */
  private samples = 1

  constructor (shared: Shared, frame: Omit<Frame, 'encoder' | 'flush' | 'device' | 'filled' | 'spend'>) {
    this.shared = shared
    let left = WORK
    const spend = (units: number): void => { if ((left -= units) < 0) fail('too many copies and clears in one submit') }
    this.frame = { ...frame, device: shared.device, encoder: () => this.encoder(), flush: () => this.flush(), filled: new Set(), spend }
    this.binder = { shared, frame: this.frame, push: () => (this.pushAt ??= shared.push.put(this.pushData)) }
  }

  encoder (): GPUCommandEncoder {
    this.compute?.end()
    this.compute = undefined
    return (this.command ??= this.shared.device.createCommandEncoder())
  }

  flush (): void {
    this.compute?.end()
    this.compute = undefined
    this.shared.push.write()
    this.pushAt = undefined
    if (this.command !== undefined) this.shared.device.queue.submit([this.command.finish()])
    this.command = undefined
  }

  run (stream: Uint32Array): void {
    let at = 0
    while (at + 2 <= stream.length) {
      const op = (stream[at] ?? 0) & 0xffff
      const bytes = stream[at + 1] ?? 0
      if (bytes < 8 || bytes % 8 !== 0 || at + bytes / 4 > stream.length) fail('a command of a wrong size')
      this.at = at
      const args = new Reader(stream.subarray(at + 2, at + bytes / 4))
      if (op === CMD.beginRendering) this.ahead(stream, at + bytes / 4)
      this.one(op, args)
      at += bytes / 4
    }
  }

  /** What the pass that begins needs made before it: its query set and its indexed fans' lists. */
  private ahead (stream: Uint32Array, from: number): void {
    this.lists.clear()
    this.passQueries = undefined
    let pipeline = this.graphicsPoint.pipeline
    let index = this.index
    let samples: number | undefined
    this.samples = 1
    for (let at = from; at + 2 <= stream.length;) {
      const op = (stream[at] ?? 0) & 0xffff
      const bytes = stream[at + 1] ?? 0
      // The next pass ends the look as well as this one's end: each command is looked ahead at once.
      if (op === CMD.endRendering || op === CMD.beginRendering || bytes < 8 || bytes % 8 !== 0 || at + bytes / 4 > stream.length) return
      const r = new Reader(stream.subarray(at + 2, at + bytes / 4))
      if (op === CMD.bindPipeline && r.u32() === 0) pipeline = this.shared.pipelines.get(r.u32())
      else if (op === CMD.draw || op === CMD.drawIndexed || op === CMD.drawIndirect) {
        if (pipeline?.kind === 'graphics' && samples === undefined) this.samples = samples = pipeline.samples
        if (op === CMD.drawIndexed) this.fanList(at, r, pipeline, index)
      } else if (op === CMD.bindIndex) index = { buffer: this.shared.objects.buffers.get(r.u32()), offset: r.u64(), format: r.u32() === 1 ? 'uint32' : 'uint16' }
      else if (op === CMD.beginQuery) {
        const pool = this.shared.objects.queryPools.get(r.u32())
        if (this.passQueries !== undefined && this.passQueries !== pool) this.frame.log('two query pools in one render pass')
        this.passQueries ??= pool
      }
      at += bytes / 4
    }
  }

  private fanList (at: number, r: Reader, pipeline: Pipeline | undefined, index: Commands['index']): void {
    if (pipeline?.kind !== 'graphics' || !pipeline.fan || index === undefined) return
    const [count, , first] = r.list(3) as [number, number, number]
    const wide = index.format === 'uint32'
    const start = index.offset / (wide ? 4 : 2) + first
    if (count >= 3 && (this.fanned += count) > 1 << 24) fail('too many indices of triangle fans in one submit')
    if (count >= 3 && (start + count) * (wide ? 4 : 2) <= index.buffer.gpu.size) this.lists.set(at, this.shared.fans.indexed(this.encoder(), index.buffer.gpu, start, count, wide, this.frame.scratch))
  }

  private dirty (): void {
    this.graphicsPoint.dirty = true
  }

  private one (op: number, r: Reader): void {
    const { objects } = this.shared
    switch (op) {
      case CMD.beginRendering: return this.begin(r)
      case CMD.endRendering:
        this.render?.end()
        this.render = undefined
        return
      case CMD.bindPipeline: {
        const point = r.u32() === 1 ? this.computePoint : this.graphicsPoint
        point.pipeline = must(this.shared.pipelines.get(r.u32()), 'pipeline')
        point.dirty = true
        return
      }
      case CMD.bindSets: return this.bindSets(r)
      case CMD.bindVertex: {
        const first = r.u32()
        for (let i = 0, n = r.count(16); i < n; i++) {
          const id = r.u32()
          const offset = r.u64()
          if (id !== 0) this.vertex.set(first + i, { buffer: objects.buffers.get(id), offset })
        }
        return this.dirty()
      }
      case CMD.bindIndex:
        this.index = { buffer: objects.buffers.get(r.u32()), offset: r.u64(), format: r.u32() === 1 ? 'uint32' : 'uint16' }
        return this.dirty()
      case CMD.viewport:
        this.viewport = [r.f32(), r.f32(), r.f32(), r.f32(), r.f32(), r.f32()]
        return this.dirty()
      case CMD.scissor:
        this.scissor = [r.i32(), r.i32(), r.u32(), r.u32()]
        return this.dirty()
      case CMD.blendConstant:
        this.blend = [r.f32(), r.f32(), r.f32(), r.f32()]
        return this.dirty()
      case CMD.stencilRef:
        this.reference = r.u32()
        return this.dirty()
      case CMD.depthBias:
        this.bias = [r.f32(), r.f32(), r.f32()]
        return this.dirty()
      case CMD.stencilMask: {
        const which = r.u32() === 1 ? 1 : 0
        this.masks = [...this.masks ?? [0xffffffff, 0xffffffff]]
        this.masks[which] = r.u32()
        return this.dirty()
      }
      case CMD.push: {
        const offset = r.u32()
        const size = r.u32()
        if (offset + size > PUSH_BYTES) fail('push constants past their end')
        this.pushData.set(r.rest(size), offset)
        this.pushAt = undefined
        this.graphicsPoint.dirty = true
        this.computePoint.dirty = true
        return
      }
      case CMD.draw: {
        const [wanted, many, first, firstInstance] = r.list(4) as [number, number, number, number]
        const pass = this.drawing(false)
        if (pass === undefined) return
        const n = this.within(wanted, first, 'vertex'), instances = this.within(many, firstInstance, 'instance')
        if (n === 0 || instances === 0) return
        if ((this.graphicsPoint.pipeline as GraphicsPipeline).fan) {
          if (n < 3 || n > 1 << 22) return
          pass.setIndexBuffer(this.shared.fans.list(n), 'uint32')
          pass.drawIndexed((n - 2) * 3, instances, 0, first, firstInstance)
          this.dirty()
        } else pass.draw(n, instances, first, firstInstance)
        return
      }
      case CMD.drawIndexed: {
        const [wanted, many, first] = r.list(3) as [number, number, number]
        const vertexOffset = r.i32()
        const pass = this.drawing(true)
        if (pass === undefined) return
        const firstInstance = r.u32()
        const fan = (this.graphicsPoint.pipeline as GraphicsPipeline).fan
        const indices = this.index === undefined ? 0 : (this.index.buffer.gpu.size - this.index.offset) / (this.index.format === 'uint32' ? 4 : 2)
        // A fan reads its own list, made of indices that were found to be there.
        const n = fan ? wanted : this.within(wanted, first, 'index', indices), instances = this.within(many, firstInstance, 'instance')
        if (n === 0 || instances === 0) return
        if ((this.graphicsPoint.pipeline as GraphicsPipeline).fan) {
          const list = this.lists.get(this.at)
          if (list === undefined) return
          pass.setIndexBuffer(list, 'uint32')
          pass.drawIndexed((n - 2) * 3, instances, 0, vertexOffset, firstInstance)
          this.dirty()
        } else pass.drawIndexed(n, instances, first, vertexOffset, firstInstance)
        return
      }
      case CMD.drawIndirect: {
        const buffer = objects.buffers.get(r.u32())
        const offset = r.u64()
        const count = r.count(1024)
        this.indirect += count
        if (this.indirect > 1 << 18) fail('too many indirect draws in one submit')
        const stride = r.u32()
        const indexed = r.u32() !== 0
        const pass = this.drawing(indexed)
        if (pass === undefined) return
        if ((this.graphicsPoint.pipeline as GraphicsPipeline).fan) return this.frame.log('an indirect draw of a triangle fan')
        for (let i = 0; i < count; i++) {
          if (indexed) pass.drawIndexedIndirect(buffer.gpu, offset + i * stride)
          else pass.drawIndirect(buffer.gpu, offset + i * stride)
        }
        return
      }
      case CMD.dispatch: {
        const [x, y, z] = r.list(3) as [number, number, number]
        const most = this.shared.device.limits.maxComputeWorkgroupsPerDimension
        if (x > most || y > most || z > most) return this.frame.log(`a dispatch of more than ${most} workgroups in one direction is left out`)
        this.computing()?.dispatchWorkgroups(x, y, z)
        return
      }
      case CMD.dispatchIndirect: {
        const buffer = objects.buffers.get(r.u32())
        this.computing()?.dispatchWorkgroupsIndirect(buffer.gpu, r.u64())
        return
      }
      case CMD.clearAttachments: return this.clearAttachments(r)
      case CMD.beginQuery: {
        const pool = objects.queryPools.get(r.u32())
        const query = r.u32()
        if (this.render === undefined || pool !== this.passQueries || query >= pool.count) return this.frame.log('a query that is not of this render pass')
        this.render.beginOcclusionQuery(query)
        this.querying = true
        return
      }
      case CMD.endQuery: {
        const pool = objects.queryPools.get(r.u32())
        const query = r.u32()
        if (!this.querying || query >= pool.count) return
        this.render?.endOcclusionQuery()
        this.querying = false
        if (this.ended.length >= 4096) fail('more than 4096 occlusion queries in one submit')
        this.ended.push({ pool, query })
        return
      }
      default:
        if (this.render !== undefined) fail('a transfer inside a render pass')
        return transfer(this.frame, this.shared, op, r)
    }
  }

  /** `count` from `first`, cut to what the bound buffers hold, with one line where it was more. */
  private within (count: number, first: number, what: 'vertex' | 'instance' | 'index', most?: number): number {
    const pipeline = this.graphicsPoint.pipeline as GraphicsPipeline
    const slots = { layouts: pipeline.layouts, vertex: new Map([...this.vertex].map(([slot, v]) => [slot, { size: v.buffer.gpu.size, offset: v.offset }])) }
    const unbound = what === 'index' && held(slots, 'vertex') === 0
    const fits = unbound ? 0 : cut(count, first, most ?? held(slots, what === 'instance' ? 'instance' : 'vertex'))
    if (fits < count) this.frame.log(`a draw that reads past its ${what} buffer, or has none bound, is cut to what is there`)
    return fits
  }

  private bindSets (r: Reader): void {
    const point = r.u32() === 1 ? this.computePoint : this.graphicsPoint
    r.u32()
    const first = r.u32()
    const count = r.count(4)
    const offsetCount = r.count(32)
    const ids = r.list(count)
    const offsets = r.list(offsetCount)
    let taken = 0
    ids.forEach((id, i) => {
      if (id === 0) return
      const set = this.shared.objects.sets.get(id)
      point.sets[first + i] = { set, offsets: offsets.slice(taken, taken += dynamicsOf(set)) }
    })
    point.dirty = true
  }

  private begin (r: Reader): void {
    const pass = readPass(r, this.shared.objects, (w, h) => {
      this.frame.spend(w * h * this.samples / 512)
      const texture = this.shared.device.createTexture({ size: [Math.max(1, w), Math.max(1, h)], format: NOTHING, sampleCount: this.samples, usage: GPUTextureUsage.RENDER_ATTACHMENT })
      this.frame.scratch.push(texture)
      return texture.createView()
    })
    this.width = pass.width
    this.height = pass.height
    this.area = pass.area
    this.target = pass.target
    if (this.passQueries !== undefined) pass.descriptor.occlusionQuerySet = this.passQueries.set
    this.render = this.encoder().beginRenderPass(pass.descriptor)
    this.querying = false
    this.current = undefined
    this.graphicsPoint.dirty = true
    const { x, y, width, height } = pass.area
    if (pass.clears.length > 0) this.shared.clearer.draw(this.frame, this.render, this.target, pass.clears, [[x, y, width, height]], this.width, this.height)
  }

  private clearAttachments (r: Reader): void {
    const pass = this.render ?? fail('vkCmdClearAttachments outside a render pass')
    const clears = Array.from({ length: r.count(9) }, () => ({ aspect: r.u32(), index: r.u32(), value: new Uint32Array(r.list(4)) }))
    const rects = Array.from({ length: r.count(64) }, () => r.list(4) as [number, number, number, number])
    this.shared.clearer.draw(this.frame, pass, this.target, clears, rects.map(([x, y, w, h]) => {
      const left = Math.min(x, this.width)
      const top = Math.min(y, this.height)
      return [left, top, Math.min(w, this.width - left), Math.min(h, this.height - top)]
    }), this.width, this.height)
    // The clear used the pass's state: the next draw sets the program's again.
    this.current = undefined
    this.graphicsPoint.dirty = true
  }

  private drawing (indexed: boolean): GPURenderPassEncoder | undefined {
    const pass = this.render ?? fail('a draw outside a render pass')
    const point = this.graphicsPoint
    const pipeline = point.pipeline as GraphicsPipeline | undefined
    if (pipeline?.kind !== 'graphics') fail('a draw with no graphics pipeline')
    if (pipeline.culled) return undefined
    const flip = (this.viewport?.[3] ?? 1) >= 0
    const reversed = (this.viewport?.[4] ?? 0) > (this.viewport?.[5] ?? 1)
    const strip = indexed && pipeline.strip ? this.index?.format : undefined
    if (!point.dirty && this.current !== undefined && (strip === undefined || strip === this.strip)) return pass
    this.strip = strip
    const textures = texturesOf(this.shared, pipeline.plain.groups, point.sets)
    const bias = pipeline.biased ? this.bias : undefined
    const masks = pipeline.masked ? this.masks : undefined
    const made = pipeline.variant({ ...textures, flip, reversed, strip, bias, masks })
    if (made !== this.current) pass.setPipeline(made.gpu)
    this.current = made
    if (!bind(this.binder, pass, made.groups, point.sets)) return undefined
    for (const [slot, v] of this.vertex) if (slot < this.shared.device.limits.maxVertexBuffers) pass.setVertexBuffer(slot, v.buffer.gpu, v.offset)
    if (this.index !== undefined) pass.setIndexBuffer(this.index.buffer.gpu, this.index.format, this.index.offset)
    if (this.viewport !== undefined) {
      const [x = 0, y = 0, w = 0, h = 0, near = 0, far = 1] = this.viewport
      pass.setViewport(x, Math.min(y, y + h), w, Math.abs(h), Math.min(near, far), Math.max(near, far))
    }
    const [sx = 0, sy = 0, sw = this.width, sh = this.height] = this.scissor ?? []
    const left = Math.max(this.area.x, Math.min(sx, this.width))
    const top = Math.max(this.area.y, Math.min(sy, this.height))
    pass.setScissorRect(left, top, Math.max(0, Math.min(sx + sw, this.area.x + this.area.width) - left), Math.max(0, Math.min(sy + sh, this.area.y + this.area.height) - top))
    const [r = 0, g = 0, b = 0, a = 0] = this.blend
    pass.setBlendConstant(pipeline.alphaConstant ? [a, a, a, a] : [r, g, b, a])
    pass.setStencilReference(this.reference)
    point.dirty = false
    return pass
  }

  private computing (): GPUComputePassEncoder | undefined {
    const point = this.computePoint
    const pipeline = point.pipeline as ComputePipeline | undefined
    if (pipeline?.kind !== 'compute') fail('a dispatch with no compute pipeline')
    if (this.render !== undefined) fail('a dispatch inside a render pass')
    if (this.compute === undefined) {
      this.compute = (this.command ??= this.shared.device.createCommandEncoder()).beginComputePass()
      point.dirty = true
    }
    if (point.dirty) {
      const made = pipeline.variant(texturesOf(this.shared, pipeline.plain.groups, point.sets))
      this.compute.setPipeline(made.gpu)
      if (!bind(this.binder, this.compute, made.groups, point.sets)) return undefined
      point.dirty = false
    }
    return this.compute
  }

  /** Ends the submit: what was encoded goes to the queue, with `last` added to it. */
  end (last: (encoder: GPUCommandEncoder) => void): void {
    this.render?.end()
    this.render = undefined
    last(this.encoder())
    this.flush()
  }
}
