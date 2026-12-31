// Copies, blits and clears. WebGPU asks that rows of a buffer copy start 256 bytes apart: where a
// program's do not, the rows go through a buffer that has them so.

import type { ByteCopy } from './bytes.ts'
import { writeDepth } from './depth.ts'
import type { Format } from './formats.ts'
import { align, type Buffer, type BufferView, type Image } from './objects.ts'
import { move, partial, readPart, writePart, type Part, type Rows } from './rows.ts'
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

const partOf = (g: Region, s: number): Part => ({ mip: g.mip, layer: g.layer + s, x: g.x, y: g.y, width: g.width, height: g.height })
const rowsOf = (buffer: GPUBuffer, offset: number, l: ReturnType<typeof layoutOf>, s: number): Rows => ({ buffer, offset: offset + s * l.rowsPerImage * l.row, step: l.row })

/** The program's own bytes in a buffer of this submit's, where the card does not have them. */
function uploaded (frame: Frame, data: Uint8Array): GPUBuffer {
  const temp = frame.device.createBuffer({ size: align(data.length, 4), usage: GPUBufferUsage.COPY_SRC, mappedAtCreation: true })
  new Uint8Array(temp.getMappedRange()).set(data)
  temp.unmap()
  frame.scratch.push(temp)
  return temp
}

export function bufferToImage (frame: Frame, bytes: ByteCopy, buffer: Buffer, image: Image, g: Region): void {
  const l = layoutOf(image, g)
  const length = ((l.slices - 1) * l.rowsPerImage + l.rows - 1) * l.row + l.rowBytes
  if (g.offset + length > buffer.gpu.size) fail('a copy past the end of its buffer')
  const host = frame.host(buffer, g.offset, length)
  if (l.aspect === 'depth-only' && image.format.gpu.startsWith('depth32float')) return depthToImage(frame, buffer, image, g, l, host)
  if (partial(image, partOf(g, 0))) {
    const from = host === undefined ? buffer.gpu : uploaded(frame, host)
    for (let s = 0; s < l.slices; s++) writePart(frame, bytes, image, partOf(g, s), l.aspect, rowsOf(from, host === undefined ? g.offset : 0, l, s))
    return
  }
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

export function imageToBuffer (frame: Frame, bytes: ByteCopy, image: Image, buffer: Buffer, g: Region): void {
  const l = layoutOf(image, g)
  if (g.offset + ((l.slices - 1) * l.rowsPerImage + l.rows - 1) * l.row + l.rowBytes > buffer.gpu.size) fail('a copy past the end of its buffer')
  // Said and left out: a refused copy would take the whole device with it.
  if (image.format.gpu.startsWith('depth24') && l.aspect !== 'stencil-only') return frame.log('a copy of 24-bit depth to a buffer')
  if (partial(image, partOf(g, 0))) {
    for (let s = 0; s < l.slices; s++) readPart(frame, bytes, image, partOf(g, s), l.aspect, rowsOf(buffer.gpu, g.offset, l, s))
    return
  }
  if ((l.row % 256 === 0 || (l.rows === 1 && l.slices === 1)) && g.offset % l.bpb === 0 && g.offset % 4 === 0) {
    frame.encoder().copyTextureToBuffer(at(image, g, l.aspect), { buffer: buffer.gpu, offset: g.offset, bytesPerRow: align(l.row, 256), rowsPerImage: l.rowsPerImage }, copySize(image, g))
    return
  }
  const step = align(l.rowBytes, 256)
  frame.spend(l.rows * l.slices * Math.max(1, step / 1024))
  const temp = frame.device.createBuffer({ size: step * l.rows * l.slices, usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST })
  frame.scratch.push(temp)
  frame.encoder().copyTextureToBuffer(at(image, g, l.aspect), { buffer: temp, bytesPerRow: step, rowsPerImage: l.rows }, copySize(image, g))
  for (let s = 0; s < l.slices; s++) move(frame, bytes, { buffer: temp, offset: s * l.rows * step, step }, rowsOf(buffer.gpu, g.offset, l, s), l.rowBytes, l.rows)
}
