// The commands that copy, blit, fill and clear outside a render pass.

import type { ByteCopy } from './bytes.ts'
import type { Buffer, Image, Objects } from './objects.ts'
import type { Resolver } from './resolve.ts'
import { bufferToImage, imageToBuffer, region, type Blitter, type Frame } from './transfer.ts'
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
        for (let i = 0, n = r.count(4096); i < n; i++) bufferToImage(frame, buffer, image, region(r))
        return
      }
      case CMD.imageToBuffer: {
        const image = objects.images.get(r.u32())
        const buffer = objects.buffers.get(r.u32())
        for (let i = 0, n = r.count(4096); i < n; i++) imageToBuffer(frame, image, buffer, region(r))
        return
      }
      case CMD.copyImage: {
        const src = objects.images.get(r.u32())
        const dst = objects.images.get(r.u32())
        for (let i = 0, n = r.count(4096); i < n; i++) {
          const [sm, sl, sx, sy, sz, dm, dl, dx, dy, dz, width, height, depth, layers, aspect] = r.list(15) as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number]
          const side = (image: Image, mip: number, x: number, y: number, z: number, layer: number): GPUTexelCopyTextureInfo =>
            ({ texture: image.gpu, mipLevel: mip, origin: { x, y, z: image.dim === '3d' ? z : layer }, aspect: src.format.depth !== true ? 'all' : aspect === 4 ? 'stencil-only' : aspect === 2 && src.format.stencil === true ? 'depth-only' : 'all' })
          frame.encoder().copyTextureToTexture(side(src, sm, sx, sy, sz, sl), side(dst, dm, dx, dy, dz, dl), { width, height, depthOrArrayLayers: src.dim === '3d' ? depth : layers })
        }
        return
      }
      case CMD.blit: {
        const src = objects.images.get(r.u32())
        const dst = objects.images.get(r.u32())
        const linear = r.u32() === 1
        for (let i = 0, n = r.count(4096); i < n; i++) {
          const [sm, sl, sx0, sy0, sx1, sy1, dm, dl, dx0, dy0, dx1, dy1, layers] = r.list(13).map(v => v | 0) as [number, number, number, number, number, number, number, number, number, number, number, number, number]
          const same = src.format.gpu === dst.format.gpu && sx1 - sx0 === dx1 - dx0 && sy1 - sy0 === dy1 - dy0 && sx1 > sx0 && sy1 > sy0
          if (same) frame.encoder().copyTextureToTexture({ texture: src.gpu, mipLevel: sm, origin: [sx0, sy0, sl] }, { texture: dst.gpu, mipLevel: dm, origin: [dx0, dy0, dl] }, [sx1 - sx0, sy1 - sy0, layers])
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

function fromData (frame: Frame, buffer: Buffer, offset: number, data: Uint8Array): void {
  if (data.length === 0) return
  const temp = frame.device.createBuffer({ size: data.length, usage: GPUBufferUsage.COPY_SRC, mappedAtCreation: true })
  new Uint8Array(temp.getMappedRange()).set(data)
  temp.unmap()
  frame.scratch.push(temp)
  frame.encoder().copyBufferToBuffer(temp, 0, buffer.gpu, offset, data.length)
}

function clear (frame: Frame, objects: Objects, color: boolean, r: Reader): void {
  const image = objects.images.get(r.u32())
  const words = color ? new Uint32Array(r.list(4)) : undefined
  const depth = color ? 0 : r.f32()
  const stencil = color ? 0 : r.u32()
  const aspect = color ? 0 : r.u32()
  const [baseMip, mips, baseLayer, layers] = r.list(4) as [number, number, number, number]
  if ((image.gpu.usage & GPUTextureUsage.RENDER_ATTACHMENT) === 0 || image.dim === '3d') return frame.log('a clear of an image that cannot be drawn to')
  if (mips > image.mips || layers > image.layers) fail('a clear past the image')
  frame.spend(mips * layers)
  for (let m = baseMip; m < baseMip + mips; m++) {
    for (let l = baseLayer; l < baseLayer + layers; l++) {
      const view = image.gpu.createView({ dimension: '2d', baseMipLevel: m, mipLevelCount: 1, baseArrayLayer: l, arrayLayerCount: 1 })
      const descriptor: GPURenderPassDescriptor = { colorAttachments: [] }
      if (words !== undefined) {
        const value = image.format.sample === 'uint' ? words : image.format.sample === 'sint' ? new Int32Array(words.buffer) : new Float32Array(words.buffer)
        descriptor.colorAttachments = [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [...value] as [number, number, number, number] }]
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
