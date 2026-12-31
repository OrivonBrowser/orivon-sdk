// The commands that copy, blit, fill and clear outside a render pass.

import { finite } from './pass.ts'
import type { ByteCopy } from './bytes.ts'
import { align, type Buffer, type Image, type Objects } from './objects.ts'
import { texelOf } from './texel-of.ts'
import type { Resolver } from './resolve.ts'
import { copyPart, covers, partial, type Part } from './rows.ts'
import type { Blitter, Box } from './blit.ts'
import { bufferToImage, imageToBuffer, region, type Frame } from './transfer.ts'
import { CMD, fail, type Reader } from './wire.ts'

export interface Tools { objects: Objects, blitter: Blitter, resolver: Resolver, bytes: ByteCopy }

export function transfer (frame: Frame, tools: Tools, op: number, r: Reader): void {
  const { objects, blitter } = tools
    switch (op) {
      case CMD.copyBuffer: {
        const src = objects.buffers.get(r.u32())
        const dst = objects.buffers.get(r.u32())
        for (let i = 0, n = r.count(4096); i < n; i++) {
          const from = r.u64()
          const to = r.u64()
          const size = r.u64()
          if (from % 4 !== 0 || to % 4 !== 0 || size % 4 !== 0) tools.bytes.copy(frame, src.gpu, from, dst.gpu, to, size)
          else frame.encoder().copyBufferToBuffer(src.gpu, from, dst.gpu, to, size)
        }
        return
      }
      case CMD.bufferToImage: {
        const buffer = objects.buffers.get(r.u32())
        const image = objects.images.get(r.u32())
        for (let i = 0, n = r.count(4096); i < n; i++) bufferToImage(frame, tools.bytes, buffer, image, region(r))
        return
      }
      case CMD.imageToBuffer: {
        const image = objects.images.get(r.u32())
        const buffer = objects.buffers.get(r.u32())
        for (let i = 0, n = r.count(4096); i < n; i++) imageToBuffer(frame, tools.bytes, image, buffer, region(r))
        return
      }
      case CMD.copyImage: {
        const src = objects.images.get(r.u32())
        const dst = objects.images.get(r.u32())
        for (let i = 0, n = r.count(4096); i < n; i++) {
          const [sm, sl, sx, sy, sz, dm, dl, dx, dy, dz, width, height, depth, layers, aspect] = r.list(15) as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number]
          const side = (image: Image, mip: number, x: number, y: number, z: number, layer: number): GPUTexelCopyTextureInfo =>
            ({ texture: image.gpu, mipLevel: mip, origin: { x, y, z: image.dim === '3d' ? z : layer }, aspect: src.format.depth !== true ? 'all' : aspect === 4 ? 'stencil-only' : aspect === 2 && src.format.stencil === true ? 'depth-only' : 'all' })
          const extent = { width, height, depthOrArrayLayers: src.dim === '3d' ? depth : layers }
          const from: Part = { mip: sm, layer: sl, x: sx, y: sy, width, height }, to: Part = { mip: dm, layer: dl, x: dx, y: dy, width, height }
          if ((src.samples > 1 || dst.samples > 1) && !(covers(src, from) && covers(dst, to))) frame.log('a copy of a part of a multisampled image, which WebGPU copies whole alone')
          else if (bare(src) === bare(dst) && (partial(src, from) || partial(dst, to))) {
            for (let k = 0; k < Math.min(layers, src.layers, dst.layers); k++) {
              for (const [bit, name, has] of [[2, 'depth-only', src.format.depth], [4, 'stencil-only', src.format.stencil]] as const) {
                if (has === true && (aspect & bit) !== 0) copyPart(frame, tools.bytes, src, { ...from, layer: sl + k }, dst, { ...to, layer: dl + k }, name)
              }
            }
          } else if (bare(src) === bare(dst)) frame.encoder().copyTextureToTexture(side(src, sm, sx, sy, sz, sl), side(dst, dm, dx, dy, dz, dl), extent)
          else reinterpret(frame, src, side(src, sm, sx, sy, sz, sl), dst, side(dst, dm, dx, dy, dz, dl), extent)
        }
        return
      }
      case CMD.blit: {
        const src = objects.images.get(r.u32())
        const dst = objects.images.get(r.u32())
        const linear = r.u32() === 1
        for (let i = 0, n = r.count(4096); i < n; i++) {
          const [sm, sl, sx0, sy0, sx1, sy1, dm, dl, dx0, dy0, dx1, dy1, layers, sz0, sz1, dz0, dz1] = r.list(17).map(v => v | 0) as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number]
          const same = src.format.gpu === dst.format.gpu && sx1 - sx0 === dx1 - dx0 && sy1 - sy0 === dy1 - dy0 && sx1 > sx0 && sy1 > sy0
          if (src.dim === '3d' || dst.dim === '3d') {
            const from = { mip: sm, layer: sl, x0: sx0, y0: sy0, x1: sx1, y1: sy1 }, to = { mip: dm, layer: dl, x0: dx0, y0: dy0, x1: dx1, y1: dy1 }
            blitDeep(frame, blitter, src, from, [sz0, sz1], dst, to, [dz0, dz1], same, linear)
          } else if (same) frame.encoder().copyTextureToTexture({ texture: src.gpu, mipLevel: sm, origin: [sx0, sy0, sl] }, { texture: dst.gpu, mipLevel: dm, origin: [dx0, dy0, dl] }, [sx1 - sx0, sy1 - sy0, layers])
          else {
            frame.spend(Math.max(0, Math.min(layers, src.layers)))
            for (let k = 0; k < Math.min(layers, src.layers); k++) {
              blitter.draw(frame, src, { mip: sm, layer: sl + k, x0: sx0, y0: sy0, x1: sx1, y1: sy1 }, dst, { mip: dm, layer: dl + k, x0: dx0, y0: dy0, x1: dx1, y1: dy1 }, linear)
            }
          }
        }
        return
      }
      case CMD.resolve: {
        const src = objects.images.get(r.u32())
        const dst = objects.images.get(r.u32())
        for (let i = 0, n = r.count(256); i < n; i++) {
          const [sm, sl, sx, sy, dm, dl, dx, dy, width, height, layers] = r.list(11) as [number, number, number, number, number, number, number, number, number, number, number]
          frame.spend(Math.min(layers, src.layers))
          for (let k = 0; k < Math.min(layers, src.layers); k++) {
            tools.resolver.resolve(frame, src, { mip: sm, layer: sl + k, x: sx, y: sy }, dst, { mip: dm, layer: dl + k, x: dx, y: dy }, width, height)
          }
        }
        return
      }
      case CMD.copyQueries: {
        const pool = objects.queryPools.get(r.u32())
        const [first, count] = r.list(2) as [number, number]
        const buffer = objects.buffers.get(r.u32())
        const offset = r.u64()
        const stride = r.u64()
        const flags = r.u32()
        return tools.resolver.queries(frame, pool, first, count, buffer, offset, stride, flags)
      }
      case CMD.clearColor:
      case CMD.clearDepth: return clear(frame, objects, op === CMD.clearColor, r)
      case CMD.fill: {
        const buffer = objects.buffers.get(r.u32())
        const offset = r.u64()
        const size = r.u64()
        const word = r.u32()
        if (offset % 4 !== 0 || size % 4 !== 0 || offset + size > buffer.gpu.size) return frame.log('a fill that is not of whole words')
        if (word !== 0) frame.spend(size / 1024)
        if (word === 0) frame.encoder().clearBuffer(buffer.gpu, offset, size)
        else fromData(frame, buffer, offset, new Uint8Array(new Uint32Array(size / 4).fill(word).buffer))
        return
      }
      case CMD.update: {
        const buffer = objects.buffers.get(r.u32())
        const offset = r.u64()
        const size = r.u32()
        const data = r.rest(size)
        if (offset % 4 !== 0 || size % 4 !== 0 || offset + size > buffer.gpu.size) return frame.log('an update that is not of whole words')
        fromData(frame, buffer, offset, data)
        return
      }
      default: fail(`command ${op}`)
    }
}

/** A blit to or from a 3D image: its box's slices one by one, each read where its middle falls in the source. */
function blitDeep (frame: Frame, blitter: Blitter, src: Image, from: Box, za: [number, number], dst: Image, to: Box, zb: [number, number], same: boolean, linear: boolean): void {
  const turned = zb[0] > zb[1]
  const [first, last] = turned ? [zb[1], zb[0]] : zb, [z0, z1] = turned ? [za[1], za[0]] : za
  const slices = last - first
  if (slices <= 0) return
  if (same && z1 - z0 === slices) {
    frame.encoder().copyTextureToTexture({ texture: src.gpu, mipLevel: from.mip, origin: [from.x0, from.y0, src.dim === '3d' ? z0 : from.layer] },
      { texture: dst.gpu, mipLevel: to.mip, origin: [to.x0, to.y0, dst.dim === '3d' ? first : to.layer] }, [from.x1 - from.x0, from.y1 - from.y0, slices])
    return
  }
  const depth = Math.max(1, src.depth >> from.mip)
  frame.spend(slices)
  for (let z = first; z < Math.min(last, Math.max(1, dst.depth >> to.mip)); z++) {
    const read = src.dim === '3d' ? (z0 + (z + 0.5 - first) / slices * (z1 - z0)) / depth : undefined
    blitter.draw(frame, src, { ...from, ...(read === undefined ? {} : { w: read }) }, dst, { ...to, ...(dst.dim === '3d' ? { slice: z } : {}) }, linear)
  }
}

const bare = (image: Image): string => image.format.gpu.replace('-srgb', '')

/** vkCmdCopyImage between formats of one texel size: WebGPU copies between like formats alone, so the bytes go
 * through a buffer. A block of the compressed side is a texel of the other. */
function reinterpret (frame: Frame, src: Image, from: GPUTexelCopyTextureInfo, dst: Image, to: GPUTexelCopyTextureInfo, extent: GPUExtent3DDictStrict): void {
  const a = src.format, b = dst.format
  if (a.bytes !== b.bytes || a.depth === true || b.depth === true || a.stencil === true || b.stencil === true) return frame.log('a copy between images of formats that do not match')
  const across = Math.ceil(extent.width / a.block), down = Math.ceil((extent.height ?? 1) / a.block), layers = extent.depthOrArrayLayers ?? 1
  if (across === 0 || down === 0 || layers === 0) return
  const bytesPerRow = align(across * a.bytes, 256)
  const length = bytesPerRow * down * layers
  if (length > MAX_REINTERPRET) return frame.log('a copy of more than 256 MiB between images of two formats')
  frame.spend(length / 1024)
  const temp = frame.device.createBuffer({ size: length, usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST })
  frame.scratch.push(temp)
  const buffer = { buffer: temp, bytesPerRow, rowsPerImage: down }
  frame.encoder().copyTextureToBuffer(from, buffer, { width: across * a.block, height: down * a.block, depthOrArrayLayers: layers })
  frame.encoder().copyBufferToTexture(buffer, to, { width: across * b.block, height: down * b.block, depthOrArrayLayers: layers })
}
const MAX_REINTERPRET = 2 ** 28

function fromData (frame: Frame, buffer: Buffer, offset: number, data: Uint8Array): void {
  if (data.length === 0) return
  const temp = frame.device.createBuffer({ size: data.length, usage: GPUBufferUsage.COPY_SRC, mappedAtCreation: true })
  new Uint8Array(temp.getMappedRange()).set(data)
  temp.unmap()
  frame.scratch.push(temp)
  frame.encoder().copyBufferToBuffer(temp, 0, buffer.gpu, offset, data.length)
}

/** The most of a cleared level that is made at once. */
const PIECE = 1 << 22

/** A clear of an image no pass can have: the colour's own bytes, written to every texel. */
function writeClear (frame: Frame, image: Image, words: Uint32Array, baseMip: number, mips: number, baseLayer: number, layers: number): void {
  const texel = texelOf(image.format.gpu, words)
  if (texel === undefined) return frame.log('a clear of an image that cannot be drawn to')
  if (mips > image.mips || layers > image.layers) fail('a clear past the image')
  frame.flush()
  for (let m = baseMip; m < baseMip + mips; m++) {
    const width = Math.max(1, image.width >> m), height = Math.max(1, image.height >> m)
    const depth = image.dim === '3d' ? Math.max(1, image.depth >> m) : layers
    const row = width * texel.length
    frame.spend(row * height * depth / 1024)
    // Written a piece at a time: a whole level of a large image would be as much memory again in this Worker.
    const rows = Math.min(height, Math.max(1, Math.floor(PIECE / row)))
    const slices = rows === height ? Math.min(depth, Math.max(1, Math.floor(PIECE / (row * height)))) : 1
    const data = new Uint8Array(row * rows * slices)
    data.set(texel)
    for (let at = texel.length; at < data.length; at *= 2) data.copyWithin(at, 0, Math.min(at, data.length - at))
    for (let z = 0; z < depth; z += slices) {
      for (let y = 0; y < height; y += rows) {
        frame.device.queue.writeTexture({ texture: image.gpu, mipLevel: m, origin: { x: 0, y, z: (image.dim === '3d' ? 0 : baseLayer) + z } }, data,
          { bytesPerRow: row, rowsPerImage: rows }, { width, height: Math.min(rows, height - y), depthOrArrayLayers: Math.min(slices, depth - z) })
      }
    }
  }
}

function clear (frame: Frame, objects: Objects, color: boolean, r: Reader): void {
  const image = objects.images.get(r.u32())
  const words = color ? new Uint32Array(r.list(4)) : undefined
  const depth = color ? 0 : r.f32()
  const stencil = color ? 0 : r.u32()
  const aspect = color ? 0 : r.u32()
  const [baseMip, mips, baseLayer, layers] = r.list(4) as [number, number, number, number]
  if ((image.gpu.usage & GPUTextureUsage.RENDER_ATTACHMENT) === 0) {
    if (words === undefined) return frame.log('a clear of an image that cannot be drawn to')
    return writeClear(frame, image, words, baseMip, mips, baseLayer, layers)
  }
  if (mips > image.mips || layers > image.layers) fail('a clear past the image')
  // A 3D image has one layer, whose slices are drawn one by one.
  const slices = (m: number): number => image.dim === '3d' ? Math.max(1, image.depth >> m) : layers
  frame.spend(mips * slices(baseMip))
  for (let m = baseMip; m < baseMip + mips; m++) {
    for (let l = baseLayer; l < baseLayer + slices(m); l++) {
      const view = image.dim === '3d' ? image.gpu.createView({ dimension: '3d', baseMipLevel: m, mipLevelCount: 1 }) : image.gpu.createView({ dimension: '2d', baseMipLevel: m, mipLevelCount: 1, baseArrayLayer: l, arrayLayerCount: 1 })
      const descriptor: GPURenderPassDescriptor = { colorAttachments: [] }
      if (words !== undefined) {
        const value = image.format.sample === 'uint' ? words : image.format.sample === 'sint' ? new Int32Array(words.buffer) : new Float32Array(words.buffer)
        descriptor.colorAttachments = [{ view, ...(image.dim === '3d' ? { depthSlice: l } : {}), loadOp: 'clear', storeOp: 'store', clearValue: [...value].map(v => finite(v)) as [number, number, number, number] }]
      } else {
        const attachment: GPURenderPassDepthStencilAttachment = { view }
        if (image.format.depth !== true && image.format.gpu.startsWith('depth')) attachment.depthReadOnly = true
        if (image.format.depth === true) Object.assign(attachment, (aspect & 2) !== 0 ? { depthLoadOp: 'clear', depthClearValue: depth, depthStoreOp: 'store' } : { depthLoadOp: 'load', depthStoreOp: 'store' })
        if (image.format.stencil === true) Object.assign(attachment, (aspect & 4) !== 0 ? { stencilLoadOp: 'clear', stencilClearValue: stencil, stencilStoreOp: 'store' } : { stencilLoadOp: 'load', stencilStoreOp: 'store' })
        descriptor.depthStencilAttachment = attachment
      }
      frame.encoder().beginRenderPass(descriptor).end()
    }
  }
}
