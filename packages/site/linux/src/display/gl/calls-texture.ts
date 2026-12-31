// Images going to textures and pixels coming back.
import { OP } from './gen/ops.ts'
import type { Ctx } from './group.ts'
import type { Args, Data, Table } from './wire.ts'
import { BGRA, internalOf, isBgra, readBgra, toRgba, unbound } from './bgra.ts'
import { isWide, tight, widen } from './wide.ts'

type Pixels = ArrayBufferView | null

/** The array WebGL wants for a type, over the same bytes where they are aligned for it. */
export function typed (type: number, bytes: Uint8Array): ArrayBufferView<ArrayBufferLike> {
  const Kind = type === 0x1400 ? Int8Array : type === 0x1401 ? Uint8Array : type === 0x1402 ? Int16Array
    : type === 0x1403 || type === 0x140b || type === 0x8d61 || type === 0x8363 || type === 0x8033 || type === 0x8034 ? Uint16Array
      : type === 0x1404 ? Int32Array : type === 0x1406 ? Float32Array : Uint32Array
  const size = Kind.BYTES_PER_ELEMENT
  if (size === 1) return new Kind(bytes.buffer as ArrayBuffer, bytes.byteOffset, bytes.length)
  if (bytes.byteOffset % size === 0 && bytes.length % size === 0) return new Kind(bytes.buffer as ArrayBuffer, bytes.byteOffset, bytes.length / size)
  const copy = new Uint8Array(Math.ceil(bytes.length / size) * size)
  copy.set(bytes)
  return new Kind(copy.buffer)
}

const HALF_FLOAT_OES = 0x8d61

/** OpenGL ES 2 names formats by the unsized one and a type; WebGL2 wants the size said. */
function sized (internal: number, format: number, type: number): [number, number, number] {
  const gl = WebGL2RenderingContext
  internal = internalOf(internal)
  if (type === HALF_FLOAT_OES) type = gl.HALF_FLOAT
  if (internal === format) {
    // GL_RED and GL_RG are formats of their own by GL_EXT_texture_rg.
    if (type === gl.FLOAT) internal = ({ [gl.RGBA]: gl.RGBA32F, [gl.RGB]: gl.RGB32F, [gl.RED]: gl.R32F, [gl.RG]: gl.RG32F } as Record<number, number>)[format] ?? internal
    else if (type === gl.HALF_FLOAT) internal = ({ [gl.RGBA]: gl.RGBA16F, [gl.RGB]: gl.RGB16F, [gl.RED]: gl.R16F, [gl.RG]: gl.RG16F } as Record<number, number>)[format] ?? internal
    else if (format === gl.RED || format === gl.RG) internal = format === gl.RED ? gl.R8 : gl.RG8
    else if (format === gl.DEPTH_COMPONENT) internal = type === gl.UNSIGNED_SHORT ? gl.DEPTH_COMPONENT16 : gl.DEPTH_COMPONENT24
    else if (format === gl.DEPTH_STENCIL) internal = gl.DEPTH24_STENCIL8
  }
  return [internal, format, type]
}

function texelBytes (format: number, type: number): number {
  if (type === 0x8363 || type === 0x8033 || type === 0x8034) return 2
  if (type === 0x8368 || type === 0x8c3b || type === 0x8c3e) return 4
  const size = type === 0x1400 || type === 0x1401 ? 1 : type === 0x1402 || type === 0x1403 || type === 0x140b || type === 0x8d61 ? 2 : 4
  const channels = format === 0x1908 || format === 0x8d99 ? 4 : format === 0x1907 || format === 0x8d98 ? 3 : format === 0x8227 || format === 0x8228 || format === 0x190a ? 2 : 1
  return size * channels
}

/** Into `to`, bytes of the program's or an offset in the pack buffer. */
export function readPixels (gl: WebGL2RenderingContext, x: number, y: number, w: number, h: number, format: number, type: number, to: Uint8Array | number): void {
  const read = (dest: Uint8Array | number): void => {
    if (typeof dest === 'number') { gl.readPixels(x, y, w, h, format, type, dest); return }
    if (type === gl.UNSIGNED_BYTE) { gl.readPixels(x, y, w, h, format, type, dest); return }
    const view = typed(type, dest)
    gl.readPixels(x, y, w, h, format, type, view)
    if (view.buffer !== dest.buffer) dest.set(new Uint8Array(view.buffer, view.byteOffset, dest.length))
  }
  const skip = gl.getParameter(gl.PACK_SKIP_PIXELS) as number
  // WebGL refuses skipped pixels that carry a row past its length; OpenGL ES only moves every row along.
  if (skip === 0 || skip + w <= ((gl.getParameter(gl.PACK_ROW_LENGTH) as number) || w)) { read(to); return }
  const at = skip * texelBytes(format, type)
  gl.pixelStorei(gl.PACK_SKIP_PIXELS, 0)
  read(typeof to === 'number' ? to + at : to.subarray(at))
  gl.pixelStorei(gl.PACK_SKIP_PIXELS, skip)
}

const source = (d: Data, type: number): number | Pixels => d.kind === 'offset' ? d.offset : d.kind === 'none' ? null : typed(type, d.bytes)
/** A sub-image with no pixels is a mistake WebGL only finds if it is given some: zeros. */
const zeros = (type: number, texels: number): ArrayBufferView => typed(type, new Uint8Array(Math.max(texels, 0) * 16))
const MOST_ZEROS = 1 << 20

export function textureCalls (t: Table, answer: (length: number) => Uint8Array): void {
  const set = (op: number, n: number, run: (c: Ctx, a: Args) => void): void => { t[op] = { words: n, run } }
  // A source is a number (the offset in the unpack buffer), an array, or null: WebGL2 has an overload for each.
  type Any = (...args: unknown[]) => void
  const call = (c: Ctx, name: 'texImage2D' | 'texSubImage2D' | 'texImage3D' | 'texSubImage3D', args: unknown[]): void => { (c.gl[name] as unknown as Any).apply(c.gl, args) }

  /** WebGL takes depth with a float and stencil from a buffer only: the program's bytes go through one. */
  const FLOAT_STENCIL = 0x8dad
  const upload = (c: Ctx, name: 'texImage2D' | 'texSubImage2D' | 'texImage3D' | 'texSubImage3D', args: unknown[]): void => {
    const pixels = args[args.length - 1]
    if (args[args.length - 2] !== FLOAT_STENCIL || !ArrayBuffer.isView(pixels)) { call(c, name, args); return }
    const gl = c.gl, staged = gl.createBuffer()
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, staged)
    gl.bufferData(gl.PIXEL_UNPACK_BUFFER, pixels, gl.STREAM_DRAW)
    call(c, name, [...args.slice(0, -1), 0])
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null)
    gl.deleteBuffer(staged)
  }

  let saidWide = false
  const sayWide = (): void => {
    if (!saidWide) console.warn('orivon-gl: not supported: a float ALPHA or LUMINANCE image from a pixel unpack buffer (WebGL2): GL_INVALID_OPERATION')
    saidWide = true
  }

  /** Pixels in the BGRA order, from the program's memory or the `length` bytes the unpack buffer has for it, as RGBA. */
  const bgra = (c: Ctx, name: 'texImage2D' | 'texSubImage2D' | 'texImage3D' | 'texSubImage3D', args: unknown[], length: number): void => {
    const gl = c.gl, at = args.length - 3, pixels = args[at + 2], made = [...args]
    made[at] = gl.RGBA
    if (typeof pixels !== 'number') { if (ArrayBuffer.isView(pixels)) made[at + 2] = toRgba(pixels as Uint8Array); call(c, name, made); return }
    if (pixels + length > (gl.getBufferParameter(gl.PIXEL_UNPACK_BUFFER, gl.BUFFER_SIZE) as number)) { c.fail(gl.INVALID_OPERATION); return }
    const bytes = new Uint8Array(length)
    gl.getBufferSubData(gl.PIXEL_UNPACK_BUFFER, pixels, bytes)
    made[at + 2] = toRgba(bytes)
    unbound(gl, gl.PIXEL_UNPACK_BUFFER, gl.PIXEL_UNPACK_BUFFER_BINDING, () => { call(c, name, made) })
  }

  /** `args` of one of the four uploads, with format and type at `at`: a narrow float image goes as RGBA. */
  const image = (c: Ctx, name: 'texImage2D' | 'texSubImage2D' | 'texImage3D' | 'texSubImage3D', args: unknown[], none = false, length = 0): void => {
    const at = args.length - 3, format = args[at] as number, type = args[at + 1] as number, pixels = args[at + 2]
    if (format === BGRA && !isBgra(format, type)) { c.fail(c.gl.INVALID_OPERATION); return }
    if (isBgra(format, type)) { bgra(c, name, args, length); return }
    if (!isWide(format, type)) { upload(c, name, args); return }
    // From an unpack buffer the narrow texels cannot be made wide: refused, never read as RGBA.
    if (typeof pixels === 'number') { c.fail(c.gl.INVALID_OPERATION); sayWide(); return }
    const whole = name.startsWith('texImage'), three = name.endsWith('3D')
    const made = [...args]
    made[at] = c.gl.RGBA
    if (whole) made[2] = type === c.gl.FLOAT ? c.gl.RGBA32F : c.gl.RGBA16F
    if (!ArrayBuffer.isView(pixels) || none) { call(c, name, made); return }
    const [w, h, d] = (whole ? args.slice(3, 6) : three ? args.slice(5, 8) : [...args.slice(4, 6), 1]) as number[]
    const wide = widen(c.gl, format, pixels, w as number, h as number, three ? d as number : 1, three)
    if (typeof wide === 'number') { c.fail(wide); return }
    made[at + 2] = wide
    tight(c.gl, () => { call(c, name, made) })
  }

  /** How many bytes of the unpack buffer the call reads: the last word, where there is such a buffer. */
  const lengthOf = (a: Args, word: number): number => a.words > word ? a.u(word) : 0
  set(OP.glTexStorage2D, 5, (c, a) => { c.gl.texStorage2D(a.u(0), a.i(1), internalOf(a.u(2)), a.i(3), a.i(4)) })
  set(OP.glCopyTexImage2D, 8, (c, a) => { c.gl.copyTexImage2D(a.u(0), a.i(1), internalOf(a.u(2)), a.i(3), a.i(4), a.i(5), a.i(6), a.i(7)) })
  set(OP.glRenderbufferStorage, 4, (c, a) => { c.gl.renderbufferStorage(a.u(0), internalOf(a.u(1)), a.i(2), a.i(3)) })

  set(OP.glBindTexture, 2, (c, a) => { c.bindTexture(a.u(0), a.u(1)) })

  let said = false
  const say = (): void => { if (!said) console.warn('orivon-gl: GL_TEXTURE_SWIZZLE is not in WebGL2'); said = true }
  // WebGL has no swizzle: asking for what is there already is no mistake.
  const parameter = (c: Ctx, pname: number, value: number, call: () => void): void => {
    if (pname < 0x8e42 || pname > 0x8e45) { call(); return }
    if (value !== 0x1903 + (pname - 0x8e42)) { c.fail(c.gl.INVALID_ENUM); say() }
  }
  set(OP.glTexParameteri, 3, (c, a) => { parameter(c, a.u(1), a.i(2), () => { c.gl.texParameteri(a.u(0), a.u(1), a.i(2)) }) })
  set(OP.glTexParameterf, 3, (c, a) => { parameter(c, a.u(1), a.f(2), () => { c.gl.texParameterf(a.u(0), a.u(1), a.f(2)) }) })

  set(OP.glTexImage2D, 10, (c, a) => {
    const [internal, format, type] = sized(a.u(2), a.u(6), a.u(7))
    image(c, 'texImage2D', [a.u(0), a.i(1), internal, a.i(3), a.i(4), a.i(5), format, type, source(a.data(8), type)], false, lengthOf(a, 10))
  })
  set(OP.glTexSubImage2D, 10, (c, a) => {
    const type = a.u(7) === HALF_FLOAT_OES ? c.gl.HALF_FLOAT : a.u(7)
    const d = a.data(8)
    if (d.kind === 'none' && a.i(4) * a.i(5) > MOST_ZEROS) { c.fail(c.gl.INVALID_VALUE); return }
    image(c, 'texSubImage2D', [a.u(0), a.i(1), a.i(2), a.i(3), a.i(4), a.i(5), a.u(6), type, d.kind === 'none' ? zeros(type, a.i(4) * a.i(5)) : source(d, type)], d.kind === 'none', lengthOf(a, 10))
  })
  set(OP.glTexImage3D, 11, (c, a) => {
    const [internal, format, type] = sized(a.u(2), a.u(7), a.u(8))
    image(c, 'texImage3D', [a.u(0), a.i(1), internal, a.i(3), a.i(4), a.i(5), a.i(6), format, type, source(a.data(9), type)], false, lengthOf(a, 11))
  })
  set(OP.glTexSubImage3D, 12, (c, a) => {
    const type = a.u(9) === HALF_FLOAT_OES ? c.gl.HALF_FLOAT : a.u(9)
    const d = a.data(10)
    if (d.kind === 'none' && a.i(5) * a.i(6) * a.i(7) > MOST_ZEROS) { c.fail(c.gl.INVALID_VALUE); return }
    image(c, 'texSubImage3D', [a.u(0), a.i(1), a.i(2), a.i(3), a.i(4), a.i(5), a.i(6), a.i(7), a.u(8), type, d.kind === 'none' ? zeros(type, a.i(5) * a.i(6) * a.i(7)) : source(d, type)], d.kind === 'none', lengthOf(a, 12))
  })

  const compressed = (op: number, name: 'compressedTexImage2D' | 'compressedTexSubImage2D' | 'compressedTexImage3D' | 'compressedTexSubImage3D', n: number): void => {
    set(op, n + 2, (c, a) => {
      const head = Array.from({ length: n }, (_, i) => a.i(i)), d = a.data(n)
      // With an unpack buffer the size is part of the call.
      const rest = d.kind === 'offset' ? [a.i(n + 2), d.offset] : [d.kind === 'bytes' ? d.bytes : new Uint8Array(0)]
      ;(c.gl[name] as unknown as Any).apply(c.gl, [...head.map((v, i) => i === 0 ? v >>> 0 : v), ...rest])
    })
  }
  compressed(OP.glCompressedTexImage2D, 'compressedTexImage2D', 6)
  compressed(OP.glCompressedTexSubImage2D, 'compressedTexSubImage2D', 7)
  compressed(OP.glCompressedTexImage3D, 'compressedTexImage3D', 7)
  compressed(OP.glCompressedTexSubImage3D, 'compressedTexSubImage3D', 9)

  set(OP.glReadPixels, 9, (c, a) => {
    const w = a.i(2), h = a.i(3), format = a.u(4), type = a.u(5), address = a.u(6), length = a.u(7), packed = a.u(8) !== 0
    // The browser goes through as many rows of nothing as it is told.
    if (w === 0 || h === 0) return
    // With no address the pixels are answered in the ring; a null destination of the program's lands there too.
    const bytes = packed ? undefined : address === 0 ? answer(length) : a.far(address, length)
    const gl = c.gl
    if (!isBgra(format, type)) { readPixels(gl, a.i(0), a.i(1), w, h, format, type, bytes ?? address); return }
    const read = (to: Uint8Array): void => { readBgra(gl, w, h, to, dest => { readPixels(gl, a.i(0), a.i(1), w, h, gl.RGBA, type, dest) }) }
    if (bytes !== undefined) { read(bytes); return }
    if (address + length > (gl.getBufferParameter(gl.PIXEL_PACK_BUFFER, gl.BUFFER_SIZE) as number)) { c.fail(gl.INVALID_OPERATION); return }
    const kept = new Uint8Array(length)
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, address, kept)
    unbound(gl, gl.PIXEL_PACK_BUFFER, gl.PIXEL_PACK_BUFFER_BINDING, () => { read(kept) })
    gl.bufferSubData(gl.PIXEL_PACK_BUFFER, address, kept)
  })
}
