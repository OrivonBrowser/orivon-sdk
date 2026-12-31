// GL_BGRA, which OpenGL ES has by GL_EXT_texture_format_BGRA8888 and GL_EXT_read_format_bgra and WebGL not at all: such
// pictures are kept as RGBA, and their bytes change places on the way in and out.
const RGBA = 0x1908, RGBA8 = 0x8058, UNSIGNED_BYTE = 0x1401
export const BGRA = 0x80e1
const BGRA8 = 0x93a1

/** The internal format WebGL is given for one of OpenGL ES. */
export const internalOf = (format: number): number => format === BGRA ? RGBA : format === BGRA8 ? RGBA8 : format
export const isBgra = (format: number, type: number): boolean => format === BGRA && type === UNSIGNED_BYTE

/** Changes red and blue of `count` texels from byte `at` on. */
function swap (bytes: Uint8Array, at: number, count: number): void {
  if ((bytes.byteOffset + at) % 4 === 0) {
    const words = new Uint32Array(bytes.buffer, bytes.byteOffset + at, count)
    for (let i = 0; i < count; i++) {
      const v = words[i] as number
      words[i] = (v & 0xff00ff00) | ((v & 0xff) << 16) | ((v >>> 16) & 0xff)
    }
    return
  }
  for (let i = at; i < at + count * 4; i += 4) { const blue = bytes[i] as number; bytes[i] = bytes[i + 2] as number; bytes[i + 2] = blue }
}

/** The same bytes for WebGL to read as RGBA, laid out as they were: rows and skipped texels are whole texels apart. */
export function toRgba (bytes: Uint8Array): Uint8Array {
  const made = bytes.slice()
  swap(made, 0, made.length >>> 2)
  return made
}

/** Runs `call` with nothing bound to `target`, a pixel buffer's. */
export function unbound (gl: WebGL2RenderingContext, target: number, binding: number, call: () => void): void {
  const buffer = gl.getParameter(binding) as WebGLBuffer | null
  gl.bindBuffer(target, null)
  call()
  gl.bindBuffer(target, buffer)
}

/** Reads pixels as BGRA into `to`: only the texels read change, not what lies between the rows. */
export function readBgra (gl: WebGL2RenderingContext, w: number, h: number, to: Uint8Array, read: (dest: Uint8Array) => void): void {
  read(to)
  if (w <= 0) return
  const get = (name: number): number => gl.getParameter(name) as number
  const align = get(gl.PACK_ALIGNMENT), row = (get(gl.PACK_ROW_LENGTH) || w) * 4, stride = Math.ceil(row / align) * align
  const first = get(gl.PACK_SKIP_ROWS) * stride + get(gl.PACK_SKIP_PIXELS) * 4
  for (let y = 0; y < h && first + y * stride + w * 4 <= to.length; y++) swap(to, first + y * stride, w)
}
