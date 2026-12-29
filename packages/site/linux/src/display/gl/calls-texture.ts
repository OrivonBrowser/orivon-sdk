// Images going to textures and pixels coming back.
import { OP } from './gen/ops.ts'
import type { Ctx } from './group.ts'
import type { Args, Data, Table } from './wire.ts'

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
  if (type === HALF_FLOAT_OES) type = gl.HALF_FLOAT
  if (internal === format) {
    if (type === gl.FLOAT) internal = format === gl.RGBA ? gl.RGBA32F : format === gl.RGB ? gl.RGB32F : internal
    else if (type === gl.HALF_FLOAT) internal = format === gl.RGBA ? gl.RGBA16F : format === gl.RGB ? gl.RGB16F : internal
    else if (format === gl.DEPTH_COMPONENT) internal = type === gl.UNSIGNED_SHORT ? gl.DEPTH_COMPONENT16 : gl.DEPTH_COMPONENT24
    else if (format === gl.DEPTH_STENCIL) internal = gl.DEPTH24_STENCIL8
  }
  return [internal, format, type]
}

const source = (d: Data, type: number): number | Pixels => d.kind === 'offset' ? d.offset : d.kind === 'none' ? null : typed(type, d.bytes)
/** A sub-image with no pixels is a mistake WebGL only finds if it is given some: zeros. */
const zeros = (type: number, texels: number): ArrayBufferView => typed(type, new Uint8Array(Math.min(Math.max(texels, 0) * 16, 1 << 24)))

export function textureCalls (t: Table): void {
  const set = (op: number, n: number, run: (c: Ctx, a: Args) => void): void => { t[op] = { words: n, run } }
  // A source is a number (the offset in the unpack buffer), an array, or null: WebGL2 has an overload for each.
  type Any = (...args: unknown[]) => void
  const call = (c: Ctx, name: 'texImage2D' | 'texSubImage2D' | 'texImage3D' | 'texSubImage3D', args: unknown[]): void => { (c.gl[name] as unknown as Any).apply(c.gl, args) }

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
    call(c, 'texImage2D', [a.u(0), a.i(1), internal, a.i(3), a.i(4), a.i(5), format, type, source(a.data(8), type)])
  })
  set(OP.glTexSubImage2D, 10, (c, a) => {
    const type = a.u(7) === HALF_FLOAT_OES ? c.gl.HALF_FLOAT : a.u(7)
    const d = a.data(8)
    call(c, 'texSubImage2D', [a.u(0), a.i(1), a.i(2), a.i(3), a.i(4), a.i(5), a.u(6), type, d.kind === 'none' ? zeros(type, a.i(4) * a.i(5)) : source(d, type)])
  })
  set(OP.glTexImage3D, 11, (c, a) => {
    const [internal, format, type] = sized(a.u(2), a.u(7), a.u(8))
    call(c, 'texImage3D', [a.u(0), a.i(1), internal, a.i(3), a.i(4), a.i(5), a.i(6), format, type, source(a.data(9), type)])
  })
  set(OP.glTexSubImage3D, 12, (c, a) => {
    const type = a.u(9) === HALF_FLOAT_OES ? c.gl.HALF_FLOAT : a.u(9)
    const d = a.data(10)
    call(c, 'texSubImage3D', [a.u(0), a.i(1), a.i(2), a.i(3), a.i(4), a.i(5), a.i(6), a.i(7), a.u(8), type, d.kind === 'none' ? zeros(type, a.i(5) * a.i(6) * a.i(7)) : source(d, type)])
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
    const x = a.i(0), y = a.i(1), w = a.i(2), h = a.i(3), format = a.u(4), type = a.u(5), address = a.u(6), length = a.u(7)
    if (a.u(8) !== 0) { c.gl.readPixels(x, y, w, h, format, type, address); return }
    // A null destination is the program's mistake, but the call's other errors are still reported.
    const bytes = address === 0 ? new Uint8Array(Math.min(length, 1 << 24)) : a.far(address, length)
    const Kind = type === c.gl.UNSIGNED_BYTE ? Uint8Array : undefined
    if (Kind !== undefined) c.gl.readPixels(x, y, w, h, format, type, bytes)
    else {
      const view = typed(type, bytes)
      c.gl.readPixels(x, y, w, h, format, type, view)
      if (view.buffer !== bytes.buffer) bytes.set(new Uint8Array(view.buffer, view.byteOffset, bytes.length))
    }
  })
}
