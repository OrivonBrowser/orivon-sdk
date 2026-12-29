// vkCmdResolveImage and vkCmdCopyQueryPoolResults: what WebGPU calls resolving.

import type { Buffer, Image, QueryPool } from './objects.ts'
import { resolvable } from './pass.ts'
import type { Frame } from './transfer.ts'
import { fail } from './wire.ts'

interface Place { mip: number, layer: number, x: number, y: number }

const AVERAGE = `
@group(0) @binding(0) var t: texture_multisampled_2d<f32>;
@group(0) @binding(1) var<uniform> offset: vec2i;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let p = vec2i(at.xy) + offset;
  return (textureLoad(t, p, 0) + textureLoad(t, p, 1) + textureLoad(t, p, 2) + textureLoad(t, p, 3)) * 0.25;
}`

export class Resolver {
  private readonly device: GPUDevice
  private readonly pipelines = new Map<string, GPURenderPipeline>()

  constructor (device: GPUDevice) {
    this.device = device
  }

  resolve (frame: Frame, src: Image, from: Place, dst: Image, to: Place, width: number, height: number): void {
    if (src.samples < 2 || dst.samples !== 1 || src.format.depth === true || (dst.gpu.usage & GPUTextureUsage.RENDER_ATTACHMENT) === 0) return frame.log('a resolve between these images')
    const view = (image: Image, p: Place): GPUTextureView => image.gpu.createView({ dimension: '2d', baseMipLevel: p.mip, mipLevelCount: 1, baseArrayLayer: p.layer, arrayLayerCount: 1 })
    const whole = from.x === 0 && from.y === 0 && to.x === 0 && to.y === 0 && width === src.width && height === src.height && width === Math.max(1, dst.width >> to.mip) && height === Math.max(1, dst.height >> to.mip)
    if (whole && src.format.gpu === dst.format.gpu && resolvable(src.format)) {
      frame.encoder().beginRenderPass({ colorAttachments: [{ view: view(src, from), resolveTarget: view(dst, to), loadOp: 'load', storeOp: 'store' }] }).end()
      return
    }
    if (src.format.sample !== 'float' || dst.format.sample !== 'float') return frame.log('a resolve of an integer image: WebGPU averages float samples alone')
    let pipeline = this.pipelines.get(dst.format.gpu)
    if (pipeline === undefined) {
      const module = this.device.createShaderModule({ code: AVERAGE })
      pipeline = this.device.createRenderPipeline({ layout: 'auto', vertex: { module }, fragment: { module, targets: [{ format: dst.format.gpu }] } })
      this.pipelines.set(dst.format.gpu, pipeline)
    }
    const offset = this.device.createBuffer({ size: 8, usage: GPUBufferUsage.UNIFORM, mappedAtCreation: true })
    new Int32Array(offset.getMappedRange()).set([from.x - to.x, from.y - to.y])
    offset.unmap()
    frame.scratch.push(offset)
    const pass = frame.encoder().beginRenderPass({ colorAttachments: [{ view: view(dst, to), loadOp: 'load', storeOp: 'store' }] })
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, this.device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: view(src, from) }, { binding: 1, resource: { buffer: offset } }] }))
    pass.setScissorRect(to.x, to.y, width, height)
    pass.draw(3)
    pass.end()
  }

  queries (frame: Frame, pool: QueryPool, first: number, count: number, buffer: Buffer, offset: number, stride: number, flags: number): void {
    if (count === 0) return
    const wide = (flags & 1) !== 0
    const word = wide ? 8 : 4
    const available = (flags & 4) !== 0
    if (first + count > pool.count || offset % word !== 0 || stride % word !== 0 || offset + (count - 1) * stride + word * (available ? 2 : 1) > buffer.gpu.size) fail('query results past their buffer')
    const results = this.device.createBuffer({ size: count * 8, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC })
    const one = this.device.createBuffer({ size: 8, usage: GPUBufferUsage.COPY_SRC, mappedAtCreation: true })
    new Uint32Array(one.getMappedRange())[0] = 1
    one.unmap()
    frame.scratch.push(results, one)
    const encoder = frame.encoder()
    encoder.resolveQuerySet(pool.set, first, count, results, 0)
    for (let i = 0; i < count; i++) {
      // A query that was ended before this command is there by the time the copy runs. Of one that was not, the
      // value is left as it is, unless partial results are asked for, and it is told as not available.
      const there = pool.ended.has(first + i)
      if (there || (flags & 8) !== 0) encoder.copyBufferToBuffer(results, i * 8, buffer.gpu, offset + i * stride, word)
      if (available) {
        if (there) encoder.copyBufferToBuffer(one, 0, buffer.gpu, offset + i * stride + word, word)
        else encoder.clearBuffer(buffer.gpu, offset + i * stride + word, word)
      }
    }
  }
}
