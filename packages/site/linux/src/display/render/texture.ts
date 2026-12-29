// The texture of one surface: made once for a size and format, then only what changed goes in.
import type { Content, Rect } from '../../seams.js'
import { format, type Format } from './formats.js'
import { gather, span } from './memory.js'
import { empty, intersect } from './rect.js'

type Pixels = Extract<Content, { kind: 'pixels' }>

export interface Texture { handle: WebGLTexture, width: number, height: number, key: string }

export interface Uploads { gl: WebGL2RenderingContext, limit: number, bytes: number, warn: (text: string) => void }

/** What is wrong with a content a program described, if anything. */
export function fault (content: Content, limit: number): string | undefined {
  const { width, height } = content
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0 || width > limit || height > limit) return `a surface of ${width}x${height} pixels cannot be shown`
  if (content.kind === 'bitmap') return undefined
  const known = format(content.format)
  if (!known) return `wl_shm format 0x${content.format.toString(16)} is not supported`
  const { stride, offset } = content
  if (!Number.isInteger(stride) || !Number.isInteger(offset) || offset < 0 || stride < width * known.bytes || offset + stride * height > 2 ** 32) return `a buffer with stride ${stride} and offset ${offset} cannot be read`
  return undefined
}

export function makeTexture (uploads: Uploads, content: Content): Texture {
  const { gl } = uploads
  const handle = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, handle)
  for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE)
  const known = content.kind === 'pixels' ? format(content.format) : undefined
  const inside = known?.bytes === 2 ? gl.RGB565 : gl.RGBA8
  gl.texStorage2D(gl.TEXTURE_2D, 1, inside, content.width, content.height)
  return { handle, width: content.width, height: content.height, key: keyOf(content) }
}

export const keyOf = (content: Content): string =>
  `${content.width}x${content.height}:${content.kind === 'bitmap' ? 'bitmap' : format(content.format)?.bytes ?? 0}`

/** Reads `rects` of the content, or all of it, into the texture. */
export function upload (uploads: Uploads, texture: Texture, content: Content, rects: readonly Rect[] | 'all'): void {
  const { gl } = uploads
  gl.bindTexture(gl.TEXTURE_2D, texture.handle)
  if (content.kind === 'bitmap') {
    // A bitmap goes in whole: the browser has no way to copy a part of it, and it is already on the graphics side.
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, content.bitmap)
    return
  }
  const known = format(content.format)
  if (!known) return
  const full = { x: 0, y: 0, width: content.width, height: content.height }
  for (const rect of rects === 'all' ? [full] : rects) {
    const part = intersect(rect, full)
    if (!empty(part)) piece(uploads, content, known, part)
  }
}

function piece (uploads: Uploads, content: Pixels, known: Format, part: Rect): void {
  const { gl } = uploads
  const { bytes } = known
  const views = content.views()
  const start = content.offset + part.y * content.stride + part.x * bytes
  const length = (part.height - 1) * content.stride + part.width * bytes
  const layout = bytes === 4 ? [gl.RGBA, gl.UNSIGNED_BYTE] as const : [gl.RGB, gl.UNSIGNED_SHORT_5_6_5] as const
  uploads.bytes += part.width * part.height * bytes
  const there = content.stride % bytes === 0 ? span(views, start, length) : undefined
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  if (there && there.address % bytes === 0) {
    // Straight from the program's memory: the rows between those of the part are skipped, not copied.
    const source = bytes === 4 ? new Uint8Array(there.buffer) : new Uint16Array(there.buffer, 0, there.buffer.byteLength >> 1)
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, content.stride / bytes)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, part.x, part.y, part.width, part.height, layout[0], layout[1], source, there.address / (bytes === 4 ? 1 : 2))
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0)
    return
  }
  // A buffer that is split over several mappings, or oddly laid out, is put together first.
  const row = part.width * bytes
  const together = new Uint8Array(row * part.height)
  for (let y = 0; y < part.height; y++) gather(views, start + y * content.stride, together.subarray(y * row, (y + 1) * row))
  const source = bytes === 4 ? together : new Uint16Array(together.buffer)
  gl.texSubImage2D(gl.TEXTURE_2D, 0, part.x, part.y, part.width, part.height, layout[0], layout[1], source)
}
