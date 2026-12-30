// Copies, blits and clears. WebGPU asks that rows of a buffer copy start 256 bytes apart: where a
// program's do not, the rows go through a buffer that has them so.

import { writeDepth } from './depth.ts'
import type { Format } from './formats.ts'
import { align, type Buffer, type BufferView, type Image } from './objects.ts'
import type { Reader } from './wire.ts'
import { fail } from './wire.ts'

export interface Frame {
  device: GPUDevice
  encoder: () => GPUCommandEncoder
  /** Submits what was encoded, so that a queue write lands after it. */
  flush: () => void
  /** Bytes of a buffer in the program's memory, where the card has not written it. */
  host: (buffer: Buffer, offset: number, length: number) => Uint8Array<ArrayBuffer> | undefined
  /** The texel buffers already filled in this submit. */
  filled: Set<BufferView>
  /** Buffers of this submit's own, destroyed after it. */
  scratch: (GPUBuffer | GPUTexture)[]
  log: (text: string) => void
  /** Counts work a few words ask for: a row, a layer or a KiB each. A submit that asks for too much ends the connection. */
  spend: (units: number) => void
}

export interface Region { offset: number, rowLength: number, imageHeight: number, aspect: number, mip: number, layer: number, layers: number, x: number, y: number, z: number, width: number, height: number, depth: number }

export function region (r: Reader): Region {
  const offset = r.u64()
  const [rowLength, imageHeight, aspect, mip, layer, layers, x, y, z, width, height, depth] = r.list(13) as [number, number, number, number, number, number, number, number, number, number, number, number]
  return { offset, rowLength, imageHeight, aspect, mip, layer, layers, x: x | 0, y: y | 0, z: z | 0, width, height, depth }
}

/** Copies are walked row by row: one larger than its image is refused before. */
function layoutOf (image: Image, g: Region): { bpb: number, row: number, rowBytes: number, rows: number, rowsPerImage: number, slices: number, aspect: GPUTextureAspect } {
  const format: Format = image.format
  if (g.width > image.width || g.height > image.height || g.depth > image.depth || g.layers > image.layers) fail('a copy larger than its image')
  const stencil = g.aspect === 4
  const bpb = stencil ? 1 : format.depth === true && format.stencil === true ? 4 : format.bytes
  const block = format.block
  const rows = Math.ceil(g.height / block)
  return {
    bpb,
    row: Math.ceil((g.rowLength || g.width) / block) * bpb,
    rowBytes: Math.ceil(g.width / block) * bpb,
    rows,
    rowsPerImage: Math.ceil((g.imageHeight || g.height) / block),
    slices: image.dim === '3d' ? g.depth : g.layers,
    aspect: stencil ? 'stencil-only' : format.depth === true ? 'depth-only' : 'all',
  }
}

const copySize = (image: Image, g: Region): GPUExtent3DStrict => {
  const block = image.format.block
  return { width: align(g.width, block), height: align(g.height, block), depthOrArrayLayers: image.dim === '3d' ? g.depth : g.layers }
}

const at = (image: Image, g: Region, aspect: GPUTextureAspect): GPUTexelCopyTextureInfo =>
  ({ texture: image.gpu, mipLevel: g.mip, origin: { x: g.x, y: g.y, z: image.dim === '3d' ? g.z : g.layer }, aspect })

export function bufferToImage (frame: Frame, buffer: Buffer, image: Image, g: Region): void {
  const l = layoutOf(image, g)
  const length = ((l.slices - 1) * l.rowsPerImage + l.rows - 1) * l.row + l.rowBytes
  if (g.offset + length > buffer.gpu.size) fail('a copy past the end of its buffer')
  const host = frame.host(buffer, g.offset, length)
  if (l.aspect === 'depth-only' && image.format.gpu.startsWith('depth32float')) return depthToImage(frame, buffer, image, g, l, host)
  if (host !== undefined) {
    frame.flush()
    frame.device.queue.writeTexture(at(image, g, l.aspect), host, { bytesPerRow: l.row, rowsPerImage: l.rowsPerImage }, copySize(image, g))
    return
  }
  if ((l.row % 256 === 0 || (l.rows === 1 && l.slices === 1)) && g.offset % l.bpb === 0) {
    frame.encoder().copyBufferToTexture({ buffer: buffer.gpu, offset: g.offset, bytesPerRow: align(l.row, 256), rowsPerImage: l.rowsPerImage }, at(image, g, l.aspect), copySize(image, g))
    return
  }
  if (l.rowBytes % 4 !== 0 || g.offset % 4 !== 0 || l.row % 4 !== 0) return frame.log('a copy to an image from rows that are not a multiple of 4 bytes')
  const step = align(l.rowBytes, 256)
  frame.spend(l.rows * l.slices * Math.max(1, step / 1024))
  const temp = frame.device.createBuffer({ size: step * l.rows * l.slices, usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST })
  frame.scratch.push(temp)
  for (let s = 0; s < l.slices; s++) {
    for (let y = 0; y < l.rows; y++) {
      frame.encoder().copyBufferToBuffer(buffer.gpu, g.offset + (s * l.rowsPerImage + y) * l.row, temp, (s * l.rows + y) * step, l.rowBytes)
    }
  }
  frame.encoder().copyBufferToTexture({ buffer: temp, bytesPerRow: step, rowsPerImage: l.rows }, at(image, g, l.aspect), copySize(image, g))
}

function depthToImage (frame: Frame, buffer: Buffer, image: Image, g: Region, l: ReturnType<typeof layoutOf>, host: Uint8Array<ArrayBuffer> | undefined): void {
  if (g.offset % 4 !== 0 || g.width === 0 || g.height === 0) return frame.log('a copy to depth from an offset that is not a multiple of 4 bytes')
  const size = [g.width, g.height] as const
  if (host !== undefined) frame.flush()
  frame.spend(g.layers * Math.max(1, g.width * g.height / 256))
  for (let s = 0; s < g.layers; s++) {
    const temp = frame.device.createTexture({ size, format: 'r32float', usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING })
    frame.scratch.push(temp)
    const offset = s * l.rowsPerImage * l.row
    if (host !== undefined) frame.device.queue.writeTexture({ texture: temp }, host, { offset, bytesPerRow: l.row, rowsPerImage: l.rows }, size)
    else if (l.row % 256 === 0 || l.rows === 1) frame.encoder().copyBufferToTexture({ buffer: buffer.gpu, offset: g.offset + offset, bytesPerRow: align(l.row, 256) }, { texture: temp }, size)
    else return frame.log('a copy to depth from rows the card wrote that are not a multiple of 256 bytes')
    writeDepth(frame, image, temp, { mip: g.mip, layer: g.layer + s, x: g.x, y: g.y, width: g.width, height: g.height })
  }
}

export function imageToBuffer (frame: Frame, image: Image, buffer: Buffer, g: Region): void {
  const l = layoutOf(image, g)
  if (g.offset + ((l.slices - 1) * l.rowsPerImage + l.rows - 1) * l.row + l.rowBytes > buffer.gpu.size) fail('a copy past the end of its buffer')
  // Said and left out: a refused copy would take the whole device with it.
  if (image.format.gpu.startsWith('depth24') && l.aspect !== 'stencil-only') return frame.log('a copy of 24-bit depth to a buffer')
  if ((l.row % 256 === 0 || (l.rows === 1 && l.slices === 1)) && g.offset % l.bpb === 0 && g.offset % 4 === 0) {
    frame.encoder().copyTextureToBuffer(at(image, g, l.aspect), { buffer: buffer.gpu, offset: g.offset, bytesPerRow: align(l.row, 256), rowsPerImage: l.rowsPerImage }, copySize(image, g))
    return
  }
  if (l.rowBytes % 4 !== 0 || g.offset % 4 !== 0 || l.row % 4 !== 0) return frame.log('a copy from an image to rows that are not a multiple of 4 bytes')
  const step = align(l.rowBytes, 256)
  frame.spend(l.rows * l.slices * Math.max(1, step / 1024))
  const temp = frame.device.createBuffer({ size: step * l.rows * l.slices, usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST })
  frame.scratch.push(temp)
  frame.encoder().copyTextureToBuffer(at(image, g, l.aspect), { buffer: temp, bytesPerRow: step, rowsPerImage: l.rows }, copySize(image, g))
  for (let s = 0; s < l.slices; s++) {
    for (let y = 0; y < l.rows; y++) {
      frame.encoder().copyBufferToBuffer(temp, (s * l.rows + y) * step, buffer.gpu, g.offset + (s * l.rowsPerImage + y) * l.row, l.rowBytes)
    }
  }
}

/** Integers are not filtered, so they are fetched: the texel the box's place falls in. */
const blit = (sample: Format['sample'], opaque: boolean, limit: string): string => `
struct P { src: vec4f }
@group(0) @binding(0) var s: sampler;
@group(0) @binding(1) var t: texture_2d<${sample === 'float' ? 'f32' : sample === 'uint' ? 'u32' : 'i32'}>;
@group(0) @binding(2) var<uniform> p: P;
struct V { @builtin(position) at: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> V {
  let c = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return V(vec4f(c.x * 2.0 - 1.0, 1.0 - c.y * 2.0, 0.0, 1.0), mix(p.src.xy, p.src.zw, c));
}
@fragment fn fs(v: V) -> @location(0) vec4<${sample === 'float' ? 'f32' : sample === 'uint' ? 'u32' : 'i32'}> {
  return ${sample === 'float' ? opaque ? 'vec4f(textureSampleLevel(t, s, v.uv, 0.0).rgb, 1.0)' : 'textureSampleLevel(t, s, v.uv, 0.0)' : `clamp(textureLoad(t, vec2i(clamp(v.uv * vec2f(textureDimensions(t)), vec2f(0.0), vec2f(textureDimensions(t)) - 1.0)), 0), ${limit})`};
}`

/** The least and most a channel of an integer format holds, as WGSL arguments of clamp. */
export function holds (format: GPUTextureFormat): string {
  const signed = format.endsWith('sint'), v = signed ? 'vec4i' : 'vec4u'
  if (format === 'rgb10a2uint') return 'vec4u(0u), vec4u(1023u, 1023u, 1023u, 3u)'
  const bits = /(8|16|32)/.exec(format)?.[1] ?? '32'
  const most = 2 ** (Number(bits) - (signed ? 1 : 0)) - 1
  return signed ? `${v}(${-most - 1}), ${v}(${most})` : `${v}(0u), ${v}(${most}u)`
}

export interface Box { mip: number, layer: number, x0: number, y0: number, x1: number, y1: number }

export class Blitter {
  private readonly device: GPUDevice
  private readonly pipelines = new Map<string, GPURenderPipeline>()

  constructor (device: GPUDevice) {
    this.device = device
  }

  draw (frame: Frame, src: Image, from: Box, dst: Image, to: Box, linear: boolean): void {
    const sample = src.format.sample
    if (sample !== dst.format.sample || src.format.depth === true || (linear && sample !== 'float')) return frame.log('a blit of a depth image, or between integers and others, that scales or converts')
    if (src.dim === '3d' || dst.dim === '3d') return frame.log('a blit of a 3D image that scales or converts')
    if ((dst.gpu.usage & GPUTextureUsage.RENDER_ATTACHMENT) === 0 || (src.gpu.usage & GPUTextureUsage.TEXTURE_BINDING) === 0) return frame.log('a blit between images that cannot be drawn')
    const opaque = src.format.opaque === true
    const key = `${dst.format.gpu} ${String(opaque)}`
    let pipeline = this.pipelines.get(key)
    if (pipeline === undefined) {
      const module = this.device.createShaderModule({ code: blit(sample, opaque, sample === 'float' ? '' : holds(dst.format.gpu)) })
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
    const uniform = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM, mappedAtCreation: true })
    new Float32Array(uniform.getMappedRange()).set([u[0] ?? 0, v[0] ?? 0, u[1] ?? 1, v[1] ?? 1])
    uniform.unmap()
    frame.scratch.push(uniform)
    const one = (image: Image, mip: number, layer: number): GPUTextureView => image.gpu.createView({ dimension: '2d', baseMipLevel: mip, mipLevelCount: 1, baseArrayLayer: layer, arrayLayerCount: 1 })
    const pass = frame.encoder().beginRenderPass({ colorAttachments: [{ view: one(dst, to.mip, to.layer), loadOp: 'load', storeOp: 'store' }] })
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
