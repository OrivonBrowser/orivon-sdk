// The commands of the command buffers of one submit, encoded for WebGPU. State that Vulkan keeps apart
// from its passes is kept here and applied at the draw that needs it.

import { aliasesOf, type Copies, type Use } from './alias.ts'
import { fitted } from './attachments.ts'
import { bind, imageClash, imagesOf, texturesOf, usesOf, type Binder, type Bound, type Written } from './bind.ts'
import { fill, stale as texelsToFill } from './texel.ts'
import { PassScope, resumed } from './scope.ts'
import { Clearer, type Target } from './clear.ts'
import { transfer, type Tools } from './encode-transfer.ts'
import type { Fans } from './fan.ts'
import { basedAt, bindSets, copiedBack, cutter, drawUses, readClears, setState, variantOf, type Point } from './pass-state.ts'
import type { PushRing } from './push.ts'
import type { Buffer, Objects, QueryPool } from './objects.ts'
import { nothingOf, readPass, seenNothing, type Area } from './pass.ts'
import type { ComputePipeline, GraphicsPipeline, Made, Pipeline } from './pipelines.ts'
import type { Frame } from './transfer.ts'
import { CMD, fail, must, PUSH_BYTES, Reader } from './wire.ts'

const CLASH = 'a buffer range bound twice as writable storage is left out of its draw or dispatch: WebGPU refuses it'
/** The most one submit may ask for of what Frame.spend counts: a second or so of this Worker, a GiB of buffers. */
const WORK = 1 << 20

export interface Shared extends Tools { device: GPUDevice, objects: Objects, pipelines: Map<number, Pipeline>, push: PushRing, ids: WeakMap<GPUBuffer, number>, counter: { value: number }, pushOnly: Map<string, GPUBindGroup>, clearer: Clearer, fans: Fans, copies: Copies, empty: Map<GPUBindGroupLayout, GPUBindGroup> }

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
  /** Whether the program's index buffer is set on the pass, which then reads it. */
  private indexSet = false
  /** What follows the command just read, once it is encoded. */
  private after: (() => void) | undefined
  /** What the index format of a strip was when `current` was chosen: an indexed draw may follow one that is not. */
  private strip: GPUIndexFormat | undefined
  /** Indirect draws, queries and fan indices of this submit: a few words of a record can ask for many. */
  private indirect = 0
  private fanned = 0
  private target: Target = { colors: [], depth: undefined, samples: 1 }
  private written: Written[] = []
  private readonly shared: Shared
  readonly frame: Frame
  private readonly binder: Binder
  /** The occlusion queries ended in this submit, for the queue to read. */
  readonly ended: { pool: QueryPool, query: number }[] = []
  private passQueries: QueryPool | undefined
  private descriptor: GPURenderPassDescriptor | undefined
  /** A query begun outside a render pass: WebGPU has queries inside one alone, so each pass until its end has it. */
  private around: { pool: QueryPool, query: number, passes: number } | undefined
  /** Whether commands of this submit have written buffers, so that a texel buffer is read where they stand. */
  private stored = false
  private readonly scope = new PassScope()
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
      this.after?.()
      this.after = undefined
      at += bytes / 4
    }
  }

  /** What the pass that begins needs made before it: its query set and its indexed fans' lists. */
  private ahead (stream: Uint32Array, from: number): void {
    this.lists.clear()
    this.passQueries = this.around?.pool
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
    if (count >= 3 && (start + count) * (wide ? 4 : 2) <= index.buffer.gpu.size) this.lists.set(at, this.shared.fans.indexed(this.encoder(), index.buffer.gpu, start, count, wide, pipeline.restart, this.frame.scratch))
  }

  private dirty (): void { this.graphicsPoint.dirty = true }

  private one (op: number, r: Reader): void {
    const { objects } = this.shared
    switch (op) {
      case CMD.beginRendering: return this.begin(r)
      case CMD.endRendering:
        if (this.around !== undefined && this.querying) this.render?.endOcclusionQuery()
        this.querying = false
        this.render?.end()
        this.render = undefined
        return
      case CMD.bindPipeline: {
        const point = r.u32() === 1 ? this.computePoint : this.graphicsPoint
        point.pipeline = must(this.shared.pipelines.get(r.u32()), 'pipeline')
        point.dirty = true
        return
      }
      case CMD.bindSets: return bindSets(r, this.shared.objects, this.graphicsPoint, this.computePoint)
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
        const within = cutter(this.graphicsPoint.pipeline as GraphicsPipeline, this.vertex, m => { this.frame.log(m) })
        const n = within(wanted, first, 'vertex'), instances = within(many, firstInstance, 'instance')
        if (n === 0 || instances === 0 || basedAt(this.graphicsPoint, this.frame.log, first, firstInstance)) return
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
        const within = cutter(this.graphicsPoint.pipeline as GraphicsPipeline, this.vertex, m => { this.frame.log(m) })
        const n = fan ? wanted : within(wanted, first, 'index', indices), instances = within(many, firstInstance, 'instance')
        if (n === 0 || instances === 0 || basedAt(this.graphicsPoint, this.frame.log, vertexOffset, firstInstance)) return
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
        const length = (count - 1) * stride + (indexed ? 20 : 16)
        if (count === 0) return
        if (offset + length > buffer.gpu.size) return this.frame.log('an indirect draw past the end of its buffer is left out')
        const args = { buffer: buffer.gpu, offset, length }
        const pass = this.drawing(indexed, args)
        if (pass === undefined) return
        if ((this.graphicsPoint.pipeline as GraphicsPipeline).fan) return this.frame.log('an indirect draw of a triangle fan')
        if ((this.graphicsPoint.pipeline as GraphicsPipeline).zeroBase) this.frame.log('an indirect draw with a shader that reads gl_BaseVertex or gl_BaseInstance: both are read as 0 (WGSL has neither)')
        for (let i = 0; i < count; i++) {
          if (indexed) pass.drawIndexedIndirect(args.buffer, args.offset + i * stride)
          else pass.drawIndirect(args.buffer, args.offset + i * stride)
        }
        return
      }
      case CMD.dispatch: {
        const [x, y, z] = r.list(3) as [number, number, number]
        const most = this.shared.device.limits.maxComputeWorkgroupsPerDimension
        if (x > most || y > most || z > most) return this.frame.log(`a dispatch of more than ${most} workgroups in one direction is left out`)
        const made = this.computing()
        made?.pass.dispatchWorkgroups(x, y, z)
        made?.after?.()
        return
      }
      case CMD.dispatchIndirect: {
        const buffer = objects.buffers.get(r.u32())
        const offset = r.u64()
        const made = this.computing({ buffer: buffer.gpu, offset })
        made?.pass.dispatchWorkgroupsIndirect(made.indirect ?? buffer.gpu, made.indirect === undefined ? offset : 0)
        made?.after?.()
        return
      }
      case CMD.clearAttachments: return this.clearAttachments(r)
      case CMD.beginQuery: {
        const pool = objects.queryPools.get(r.u32())
        const query = r.u32()
        if (this.render === undefined && query < pool.count) {
          this.around = { pool, query, passes: 0 }
          return
        }
        if (this.render === undefined || pool !== this.passQueries || query >= pool.count) return this.frame.log('a query that is not of this render pass')
        this.render.beginOcclusionQuery(query)
        this.querying = true
        return
      }
      case CMD.endQuery: {
        const pool = objects.queryPools.get(r.u32())
        const query = r.u32()
        const around = this.around?.pool === pool && this.around.query === query
        if (around && this.around?.passes === 0) seenNothing(this.encoder(), nothingOf(this.frame, 1)(1, 1), pool.set, query)
        if (around) this.around = undefined
        else if (!this.querying || query >= pool.count) return
        else this.render?.endOcclusionQuery()
        this.querying = false
        if (this.ended.length >= 4096) fail('more than 4096 occlusion queries in one submit')
        this.ended.push({ pool, query })
        pool.ended.add(query)
        return
      }
      case CMD.resetQueries: {
        const pool = objects.queryPools.get(r.u32())
        const [first, count] = r.list(2) as [number, number]
        for (let q = first; q < Math.min(first + count, pool.count); q++) pool.ended.delete(q)
        return
      }
      default:
        if (this.render !== undefined) fail('a transfer inside a render pass')
        this.wrote()
        return transfer(this.frame, this.shared, op, r)
    }
  }

  private begin (r: Reader): void {
    const pass = readPass(r, this.shared.objects, nothingOf(this.frame, this.samples))
    if (pass.unresolved) this.frame.log('a resolve attachment of an integer or 32-bit float format is not written: WebGPU averages float samples alone')
    this.width = pass.width
    this.height = pass.height
    this.area = pass.area
    this.target = pass.target
    this.written = pass.written
    if (this.passQueries !== undefined) pass.descriptor.occlusionQuerySet = this.passQueries.set
    this.render = this.encoder().beginRenderPass(pass.descriptor)
    this.descriptor = pass.descriptor
    this.scope.clear()
    this.querying = false
    if (this.around !== undefined && this.around.pool === this.passQueries) {
      if (++this.around.passes === 2) this.frame.log('an occlusion query around several render passes answers for the last one alone')
      this.render.beginOcclusionQuery(this.around.query)
      this.querying = true
    }
    this.current = undefined
    this.indexSet = false
    this.graphicsPoint.dirty = true
    if (pass.clears.length > 0) this.shared.clearer.draw(this.frame, this.render, this.target, pass.clears, [[pass.area.x, pass.area.y, pass.area.width, pass.area.height]], this.width, this.height)
  }

  private clearAttachments (r: Reader): void {
    const pass = this.render ?? fail('vkCmdClearAttachments outside a render pass'), { clears, rects } = readClears(r, this.width, this.height)
    this.shared.clearer.draw(this.frame, pass, this.target, clears, rects, this.width, this.height)
    // The clear used the pass's state: the next draw sets the program's again.
    this.current = undefined
    this.graphicsPoint.dirty = true
  }

  /** The pass to draw in, its state set. `args` of an indirect draw is moved to a copy where its shaders write it. */
  private drawing (indexed: boolean, args?: { buffer: GPUBuffer, offset: number, length: number }): GPURenderPassEncoder | undefined {
    let pass = this.render ?? fail('a draw outside a render pass')
    const point = this.graphicsPoint
    const pipeline = point.pipeline as GraphicsPipeline | undefined
    if (pipeline?.kind !== 'graphics') fail('a draw with no graphics pipeline')
    if (pipeline.culled) return undefined
    const flip = (this.viewport?.[3] ?? 1) >= 0
    const reversed = (this.viewport?.[4] ?? 0) > (this.viewport?.[5] ?? 1)
    const strip = indexed && pipeline.strip ? this.index?.format : undefined
    // An indirect draw reads a buffer of its own, which the pass may have written.
    if (args === undefined && !point.dirty && this.current !== undefined && (strip === undefined || strip === this.strip) && (!indexed || this.indexSet)) return pass
    this.strip = strip
    const fit = fitted(pipeline.outputs, this.target)
    if (fit === 'cannot') {
      this.frame.log('a draw with a pipeline made for a render pass with other attachments is left out: WebGPU refuses it')
      return undefined
    }
    const formats = fit === 'same' ? undefined : fit
    const textures = texturesOf(this.shared, pipeline.plain.groups, point.sets)
    const bias = pipeline.biased ? this.bias : undefined
    const masks = pipeline.masked ? this.masks : undefined
    const made = variantOf(() => pipeline.variant({ ...textures, flip, reversed, strip, bias, masks, ...(formats === undefined ? {} : { formats }) }), m => { this.frame.log(m) })
    if (made === undefined) return undefined
    const clash = imageClash(made.groups, point.sets, this.written)
    if (clash !== undefined) {
      this.frame.log(`a draw that ${clash} is left out: WebGPU refuses it`)
      return undefined
    }
    const index = indexed ? this.index : undefined
    const { uses, shared, own, used, unmoved } = drawUses(made.groups, point.sets, pipeline, this.vertex, index, args?.buffer)
    if (shared === 'clash' || used === undefined) {
      this.frame.log(shared === 'clash' ? CLASH : 'a draw that writes a buffer it fetches vertices or indices from is left out: WebGPU refuses it')
      return undefined
    }
    let moved: Map<string, GPUBufferBinding> | undefined
    const stale = this.querying || !this.stored ? [] : texelsToFill(this.frame, made.groups, point.sets)
    if (shared.length > 0 || own || stale.length > 0 || this.scope.conflicts(used)) {
      // The pass is ended, for the copies to be made and for WebGPU to count its buffers anew.
      if (this.querying) {
        this.frame.log('a draw in an occlusion query that reads a buffer or an image written in its pass, or writes one read, is left out')
        return undefined
      }
      pass.end()
      const encoder = this.encoder()
      if (shared.length > 0) moved = new Map(shared.map((u, i) => [u.at, this.shared.copies.of(this.frame, encoder, u.buffer, u.offset, u.size, u.type, i, u.least, u.bound)]))
      if (args !== undefined && own) Object.assign(args, { buffer: this.shared.copies.of(this.frame, encoder, args.buffer, args.offset, args.length, 'indirect', 0).buffer, offset: 0 })
      for (const v of stale) fill(this.frame, encoder, v)
      pass = this.render = encoder.beginRenderPass(resumed(this.descriptor ?? fail('a pass with no beginning')))
      this.current = undefined
      this.indexSet = false
      this.scope.clear()
    }
    // What is read from a copy is not read from the buffer.
    this.scope.add(moved === undefined ? used : { ...used, ...unmoved(moved) })
    if (made !== this.current) pass.setPipeline(made.gpu)
    this.current = made
    this.after = this.writtenBack(shared, moved)
    if (!bind(this.binder, pass, made.groups, point.sets, moved)) return undefined
    if (uses.some(u => u.type === 'storage') || (used.stored?.length ?? 0) > 0) this.wrote()
    setState(pass, pipeline, { vertex: this.vertex, index, viewport: this.viewport, scissor: this.scissor, blend: this.blend, reference: this.reference, area: this.area, width: this.width, height: this.height })
    if (index !== undefined) this.indexSet = true
    // A texel buffer that what was just written fills is stale for the next draw, which looks again.
    point.dirty = moved !== undefined || (!this.querying && this.stored && texelsToFill(this.frame, made.groups, point.sets).length > 0)
    return pass
  }

  /** What a draw wrote into the copy of a short block goes back after it, between this pass and the next. */
  private writtenBack (shared: Use[], moved: Map<string, GPUBufferBinding> | undefined): (() => void) | undefined {
    const back = copiedBack(shared, moved, () => this.encoder())
    return back && (() => {
      this.render?.end()
      back()
      this.render = this.encoder().beginRenderPass(resumed(this.descriptor ?? fail('a pass with no beginning')))
      this.current = undefined
      this.indexSet = false
      this.scope.clear()
    })
  }

  private wrote (): void {
    this.stored = true
    this.frame.filled.clear()
  }

  /** The pass to dispatch in. `indirect` is the copy of `args` to read, where the shader writes that buffer. */
  private computing (args?: { buffer: GPUBuffer, offset: number }): { pass: GPUComputePassEncoder, indirect?: GPUBuffer, after?: () => void } | undefined {
    const point = this.computePoint
    const pipeline = point.pipeline as ComputePipeline | undefined
    if (pipeline?.kind !== 'compute') fail('a dispatch with no compute pipeline')
    if (this.render !== undefined) fail('a dispatch inside a render pass')
    if (this.compute === undefined) {
      this.compute = (this.command ??= this.shared.device.createCommandEncoder()).beginComputePass()
      point.dirty = true
    }
    if (!point.dirty && args === undefined) return { pass: this.compute }
    const made = variantOf(() => pipeline.variant(texturesOf(this.shared, pipeline.plain.groups, point.sets)), m => { this.frame.log(m) })
    if (made === undefined) return undefined
    const clash = imageClash(made.groups, point.sets)
    if (clash !== undefined) {
      this.frame.log(`a dispatch that ${clash} is left out: WebGPU refuses it`)
      return undefined
    }
    const uses = usesOf(made.groups, point.sets)
    const shared = aliasesOf(uses)
    if (shared === 'clash') {
      this.frame.log(CLASH)
      return undefined
    }
    const own = args !== undefined && uses.some(u => u.type === 'storage' && u.buffer === args.buffer)
    let moved: Map<string, GPUBufferBinding> | undefined
    let indirect: GPUBuffer | undefined
    // A copy is made between passes, and again for every dispatch that reads it.
    const stale = this.stored ? texelsToFill(this.frame, made.groups, point.sets) : []
    if (shared.length > 0 || own || stale.length > 0) {
      const encoder = this.encoder()
      moved = new Map(shared.map((u, i) => [u.at, this.shared.copies.of(this.frame, encoder, u.buffer, u.offset, u.size, u.type, i, u.least, u.bound)]))
      if (own && args !== undefined) indirect = this.shared.copies.of(this.frame, encoder, args.buffer, args.offset, 12, 'indirect', 0).buffer
      for (const v of stale) fill(this.frame, encoder, v)
      this.compute = encoder.beginComputePass()
    }
    this.compute.setPipeline(made.gpu)
    if (!bind(this.binder, this.compute, made.groups, point.sets, moved)) return undefined
    if (uses.some(u => u.type === 'storage') || imagesOf(made.groups, point.sets, 'stored').length > 0) this.wrote()
    // A dispatch that wrote what a texel buffer it reads is filled from looks again, though nothing is bound anew.
    point.dirty = moved !== undefined || (this.stored && texelsToFill(this.frame, made.groups, point.sets).length > 0)
    const after = copiedBack(shared, moved, () => this.encoder())
    return { pass: this.compute, ...(indirect === undefined ? {} : { indirect }), ...(after === undefined ? {} : { after }) }
  }

  /** Ends the submit: what was encoded goes to the queue, with `last` added to it. */
  end (last: (encoder: GPUCommandEncoder) => void): void {
    this.render?.end()
    this.render = undefined
    last(this.encoder())
    this.flush()
  }
}
