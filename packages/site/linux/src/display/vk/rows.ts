// Rows moved where WebGPU's own copies cannot: between rows that do not stand on multiples of 4, and in and out
// of a part of a depth or stencil image, which WebGPU copies only whole. A part is read from, or changed in, a
// whole slice held in a buffer.

import type { ByteCopy } from './bytes.ts'
import { writeDepth } from './depth.ts'
import { align, type Image } from './objects.ts'
import type { Frame } from './transfer.ts'

export interface Rows { buffer: GPUBuffer, offset: number, step: number }
export interface Part { mip: number, layer: number, x: number, y: number, width: number, height: number }

const sizeOf = (image: Image, mip: number): [number, number] => [Math.max(1, image.width >> mip), Math.max(1, image.height >> mip)]

export function covers (image: Image, p: Part): boolean {
  const [width, height] = sizeOf(image, p.mip)
  return p.x === 0 && p.y === 0 && p.width === width && p.height === height
}

/** Whether a copy of `p` is one of a part of a depth or stencil image. */
export const partial = (image: Image, p: Part): boolean => (image.format.depth === true || image.format.stencil === true) && !covers(image, p)

export const texelBytes = (image: Image, aspect: GPUTextureAspect): number => aspect === 'stencil-only' ? 1 : image.format.gpu === 'depth16unorm' ? 2 : 4

export function move (frame: Frame, bytes: ByteCopy, from: Rows, to: Rows, rowBytes: number, rows: number): void {
  frame.spend(rows * Math.max(1, rowBytes / 1024))
  for (let y = 0; y < rows; y++) {
    const a = from.offset + y * from.step, b = to.offset + y * to.step
    if (a % 4 === 0 && b % 4 === 0 && rowBytes % 4 === 0) frame.encoder().copyBufferToBuffer(from.buffer, a, to.buffer, b, rowBytes)
    else bytes.copy(frame, from.buffer, a, to.buffer, b, rowBytes)
  }
}

/** A whole layer of one aspect of one level, read into a buffer. */
function whole (frame: Frame, image: Image, mip: number, layer: number, aspect: GPUTextureAspect): { rows: Rows, size: [number, number], texel: GPUTexelCopyTextureInfo } {
  const size = sizeOf(image, mip)
  const texel = { texture: image.gpu, mipLevel: mip, origin: { x: 0, y: 0, z: layer }, aspect }
  const step = align(size[0] * texelBytes(image, aspect), 256)
  frame.spend(step * size[1] / 1024)
  const buffer = frame.device.createBuffer({ size: step * size[1], usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST })
  frame.scratch.push(buffer)
  frame.encoder().copyTextureToBuffer(texel, { buffer, bytesPerRow: step }, size)
  return { rows: { buffer, offset: 0, step }, size, texel }
}

const within = (rows: Rows, p: Part, bpb: number): Rows => ({ buffer: rows.buffer, offset: p.y * rows.step + p.x * bpb, step: rows.step })

/** The part `p` of a depth or stencil image into the rows of `to`. */
export function readPart (frame: Frame, bytes: ByteCopy, image: Image, p: Part, aspect: GPUTextureAspect, to: Rows): void {
  if (p.width === 0 || p.height === 0) return
  const bpb = texelBytes(image, aspect)
  move(frame, bytes, within(whole(frame, image, p.mip, p.layer, aspect).rows, p, bpb), to, p.width * bpb, p.height)
}

/** The rows of `from` into the part `p` of a depth or stencil image, the rest of which stays. */
export function writePart (frame: Frame, bytes: ByteCopy, image: Image, p: Part, aspect: GPUTextureAspect, from: Rows): void {
  if (p.width === 0 || p.height === 0) return
  const bpb = texelBytes(image, aspect)
  // WebGPU copies to no 32-bit depth: it is drawn.
  if (aspect === 'depth-only' && image.format.gpu.startsWith('depth32float')) {
    const temp = frame.device.createTexture({ size: [p.width, p.height], format: 'r32float', usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING })
    frame.scratch.push(temp)
    frame.encoder().copyBufferToTexture({ buffer: from.buffer, offset: from.offset, bytesPerRow: from.step }, { texture: temp }, [p.width, p.height])
    return writeDepth(frame, image, temp, p)
  }
  const held = whole(frame, image, p.mip, p.layer, aspect)
  move(frame, bytes, from, within(held.rows, p, bpb), p.width * bpb, p.height)
  frame.encoder().copyBufferToTexture({ buffer: held.rows.buffer, bytesPerRow: held.rows.step }, held.texel, held.size)
}

/** A part of one depth or stencil image into another's: each aspect goes through a buffer. */
export function copyPart (frame: Frame, bytes: ByteCopy, src: Image, from: Part, dst: Image, to: Part, aspect: GPUTextureAspect): void {
  if (from.width === 0 || from.height === 0) return
  const bpb = texelBytes(src, aspect)
  writePart(frame, bytes, dst, to, aspect, within(whole(frame, src, from.mip, from.layer, aspect).rows, from, bpb))
}
