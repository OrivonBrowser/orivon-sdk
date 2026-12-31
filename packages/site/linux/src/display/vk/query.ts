// An occlusion query that more than one pass of WebGPU answers: around several render passes, or in a pass
// that had to be ended and gone on with. Each pass writes the query's place in its pool and the next writes
// over it, so what each found is taken between them, and the whole answer is put there at the end.

import type { QueryPool } from './objects.ts'
import { seenNothing } from './pass.ts'
import { NOTHING } from './pipelines.ts'
import type { Frame } from './transfer.ts'

const SHADERS = `
@group(0) @binding(0) var<storage, read> part: array<u32, 2>;
@group(0) @binding(1) var<storage, read_write> draw: array<u32, 4>;
@compute @workgroup_size(1) fn add() { if ((part[0] | part[1]) != 0u) { draw[0] = 3u; } }
@vertex fn any(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.5, 1.0);
}`

export class Sums {
  private readonly device: GPUDevice
  private made: { add: GPUComputePipeline, any: GPURenderPipeline } | undefined

  constructor (device: GPUDevice) {
    this.device = device
  }

  pipelines (): { add: GPUComputePipeline, any: GPURenderPipeline } {
    if (this.made !== undefined) return this.made
    const module = this.device.createShaderModule({ code: SHADERS })
    return (this.made = {
      add: this.device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'add' } }),
      any: this.device.createRenderPipeline({ layout: 'auto', vertex: { module, entryPoint: 'any' }, depthStencil: { format: NOTHING, depthCompare: 'always', depthWriteEnabled: false } }),
    })
  }
}

export class Query {
  /** How many passes' answers have been taken. */
  parts = 0
  private one: GPUBuffer | undefined
  private draw: GPUBuffer | undefined
  private readonly sums: Sums
  private readonly frame: Frame
  readonly pool: QueryPool
  readonly index: number

  constructor (sums: Sums, frame: Frame, pool: QueryPool, index: number) {
    this.sums = sums
    this.frame = frame
    this.pool = pool
    this.index = index
  }

  get split (): boolean { return this.parts > 0 }

  /** After a pass that wrote the query has ended. */
  take (): void {
    this.frame.spend(1)
    const { device } = this.frame
    const { add } = this.sums.pipelines()
    if (this.one === undefined) {
      this.one = device.createBuffer({ size: 8, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.STORAGE })
      this.draw = device.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT, mappedAtCreation: true })
      new Uint32Array(this.draw.getMappedRange()).set([0, 1, 0, 0])
      this.draw.unmap()
      this.frame.scratch.push(this.one, this.draw)
    }
    const encoder = this.frame.encoder()
    encoder.resolveQuerySet(this.pool.set, this.index, 1, this.one, 0)
    const pass = encoder.beginComputePass()
    pass.setPipeline(add)
    pass.setBindGroup(0, device.createBindGroup({ layout: add.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.one } }, { binding: 1, resource: { buffer: this.draw as GPUBuffer } }] }))
    pass.dispatchWorkgroups(1)
    pass.end()
    this.parts++
  }

  /** Writes the query as passed when any part did: a draw of one triangle, or of none. */
  put (nothing: GPUTextureView): void {
    if (this.draw === undefined) return
    const pass = this.frame.encoder().beginRenderPass({ colorAttachments: [], occlusionQuerySet: this.pool.set, depthStencilAttachment: { view: nothing, depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'discard' } })
    pass.setPipeline(this.sums.pipelines().any)
    pass.beginOcclusionQuery(this.index)
    pass.drawIndirect(this.draw, 0)
    pass.endOcclusionQuery()
    pass.end()
  }
}

/** The queries of a submit: the one the pass is counting, and those begun outside the passes they span. */
export class Running {
  /** What the pass now open counts for. */
  private open: Query | undefined
  /** Begun outside a render pass: WebGPU has queries inside one alone, so each pass until its end has it. */
  private around: { query: Query, passes: number } | undefined
  /** Ended in a pass that had been split: put together when the pass they last wrote in ends. */
  private closing: Query[] = []
  private readonly sums: Sums
  private readonly frame: Frame
  private readonly nothing: () => GPUTextureView

  constructor (sums: Sums, frame: Frame, nothing: () => GPUTextureView) {
    this.sums = sums
    this.frame = frame
    this.nothing = nothing
  }

  get counting (): boolean { return this.open !== undefined }

  /** The pool a pass that begins now must be made with. */
  get spanning (): QueryPool | undefined { return this.around?.query.pool }

  /** A render pass of the program's, or one that goes on from an ended one, has begun. `again`: the latter. */
  begun (pass: GPURenderPassEncoder, set: QueryPool | undefined, again = false): void {
    if (!again && this.around !== undefined && this.around.query.pool === set) {
      this.around.passes++
      this.open = this.around.query
    }
    if (this.open !== undefined) pass.beginOcclusionQuery(this.open.index)
  }

  begin (pass: GPURenderPassEncoder, pool: QueryPool, index: number): void {
    this.open = new Query(this.sums, this.frame, pool, index)
    pass.beginOcclusionQuery(index)
  }

  beginAround (pool: QueryPool, index: number): void {
    this.around = { query: new Query(this.sums, this.frame, pool, index), passes: 0 }
  }

  /** Ends a render pass; a query it was counting for goes on in the next one. */
  endPass (pass: GPURenderPassEncoder): void {
    if (this.open !== undefined) pass.endOcclusionQuery()
    pass.end()
    this.open?.take()
    for (const q of this.closing) {
      q.take()
      q.put(this.nothing())
    }
    this.closing = []
  }

  /** The program's own end of a render pass: a query begun inside it is over. */
  finishPass (pass: GPURenderPassEncoder): void {
    this.endPass(pass)
    this.open = undefined
  }

  /** vkCmdEndQuery. False where the query was not one that is counting. */
  end (pass: GPURenderPassEncoder | undefined, pool: QueryPool, index: number): boolean {
    const around = this.around
    if (around !== undefined && around.query.pool === pool && around.query.index === index) {
      this.around = undefined
      if (pass !== undefined && this.open !== undefined) {
        // Ended inside a pass it was begun outside of, which Vulkan does not allow.
        pass.endOcclusionQuery()
        this.open = undefined
        return false
      }
      if (around.passes === 0) seenNothing(this.frame.encoder(), this.nothing(), pool.set, index)
      else if (around.query.parts > 1) around.query.put(this.nothing())
      return true
    }
    if (this.open === undefined || pass === undefined) return false
    pass.endOcclusionQuery()
    if (this.open.split) this.closing.push(this.open)
    this.open = undefined
    return true
  }
}
