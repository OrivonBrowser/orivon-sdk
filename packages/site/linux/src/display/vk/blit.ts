// vkCmdBlitImage, where it scales, mirrors or converts: a draw reads the source and writes the destination.

import type { Format } from './formats.ts'
import type { Image } from './objects.ts'
import type { Frame } from './transfer.ts'

/** Integers are not filtered, so they are fetched: the texel the box's place falls in. */
const blit = (sample: Format['sample'], opaque: boolean, limit: string, deep: boolean): string => {
  const at = deep ? 'vec3f(v.uv, p.w)' : 'v.uv', n = deep ? '3' : '2', size = `vec${n}f(textureDimensions(t))`
  const texel = `vec${n}i(clamp(${at} * ${size}, vec${n}f(0.0), ${size} - 1.0))`
  return `
struct P { src: vec4f, w: f32 }
@group(0) @binding(0) var s: sampler;
@group(0) @binding(1) var t: texture_${deep ? '3d' : '2d'}<${sample === 'float' ? 'f32' : sample === 'uint' ? 'u32' : 'i32'}>;
@group(0) @binding(2) var<uniform> p: P;
struct V { @builtin(position) at: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> V {
  let c = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return V(vec4f(c.x * 2.0 - 1.0, 1.0 - c.y * 2.0, 0.0, 1.0), mix(p.src.xy, p.src.zw, c));
}
@fragment fn fs(v: V) -> @location(0) vec4<${sample === 'float' ? 'f32' : sample === 'uint' ? 'u32' : 'i32'}> {
  return ${sample === 'float' ? opaque ? `vec4f(textureSampleLevel(t, s, ${at}, 0.0).rgb, 1.0)` : `textureSampleLevel(t, s, ${at}, 0.0)` : `clamp(textureLoad(t, ${texel}, 0), ${limit})`};
}`
}

/** The least and most a channel of an integer format holds, as WGSL arguments of clamp. */
export function holds (format: GPUTextureFormat): string {
  const signed = format.endsWith('sint'), v = signed ? 'vec4i' : 'vec4u'
  if (format === 'rgb10a2uint') return 'vec4u(0u), vec4u(1023u, 1023u, 1023u, 3u)'
  const bits = /(8|16|32)/.exec(format)?.[1] ?? '32'
  const most = 2 ** (Number(bits) - (signed ? 1 : 0)) - 1
  return signed ? `${v}(${-most - 1}), ${v}(${most})` : `${v}(0u), ${v}(${most}u)`
}

/** `w`: where in a 3D source's depth to read, from 0 to 1. `slice`: which of a 3D destination's to draw. */
export interface Box { mip: number, layer: number, x0: number, y0: number, x1: number, y1: number, w?: number, slice?: number }

export class Blitter {
  private readonly device: GPUDevice
  private readonly pipelines = new Map<string, GPURenderPipeline>()

  constructor (device: GPUDevice) {
    this.device = device
  }

  draw (frame: Frame, src: Image, from: Box, dst: Image, to: Box, linear: boolean): void {
    const sample = src.format.sample
    if (sample !== dst.format.sample || src.format.depth === true || (linear && sample !== 'float')) return frame.log('a blit of a depth image, or between integers and others, that scales or converts')
    const deep = src.dim === '3d'
    if ((dst.gpu.usage & GPUTextureUsage.RENDER_ATTACHMENT) === 0 || (src.gpu.usage & GPUTextureUsage.TEXTURE_BINDING) === 0) return frame.log('a blit between images that cannot be drawn')
    const opaque = src.format.opaque === true
    const key = `${dst.format.gpu} ${String(opaque)} ${String(deep)}`
    let pipeline = this.pipelines.get(key)
    if (pipeline === undefined) {
      const module = this.device.createShaderModule({ code: blit(sample, opaque, sample === 'float' ? '' : holds(dst.format.gpu), deep) })
      pipeline = this.device.createRenderPipeline({ layout: 'auto', vertex: { module }, fragment: { module, targets: [{ format: dst.format.gpu }] } })
      this.pipelines.set(key, pipeline)
    }
    const width = Math.max(1, src.width >> from.mip)
    const height = Math.max(1, src.height >> from.mip)
    // The destination box is drawn left to right, top to bottom; a mirrored one swaps the source edges.
    const u = [from.x0 / width, from.x1 / width]
    const v = [from.y0 / height, from.y1 / height]
    if (to.x0 > to.x1) u.reverse()
    if (to.y0 > to.y1) v.reverse()
    const uniform = this.device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM, mappedAtCreation: true })
    new Float32Array(uniform.getMappedRange()).set([u[0] ?? 0, v[0] ?? 0, u[1] ?? 1, v[1] ?? 1, from.w ?? 0])
    uniform.unmap()
    frame.scratch.push(uniform)
    const one = (image: Image, mip: number, layer: number): GPUTextureView => image.gpu.createView(image.dim === '3d' ? { dimension: '3d', baseMipLevel: mip, mipLevelCount: 1 } : { dimension: '2d', baseMipLevel: mip, mipLevelCount: 1, baseArrayLayer: layer, arrayLayerCount: 1 })
    const pass = frame.encoder().beginRenderPass({ colorAttachments: [{ view: one(dst, to.mip, to.layer), ...(to.slice === undefined ? {} : { depthSlice: to.slice }), loadOp: 'load', storeOp: 'store' }] })
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, this.device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [...(sample === 'float' ? [{ binding: 0, resource: this.device.createSampler({ magFilter: linear ? 'linear' : 'nearest', minFilter: linear ? 'linear' : 'nearest' }) }] : []), { binding: 1, resource: one(src, from.mip, from.layer) }, { binding: 2, resource: { buffer: uniform } }],
    }))
    pass.setViewport(Math.min(to.x0, to.x1), Math.min(to.y0, to.y1), Math.abs(to.x1 - to.x0), Math.abs(to.y1 - to.y0), 0, 1)
    pass.draw(3)
    pass.end()
  }
}
