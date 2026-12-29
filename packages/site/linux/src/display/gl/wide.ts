// OpenGL ES 2 has float and half float textures of ALPHA, LUMINANCE and LUMINANCE_ALPHA; WebGL2 takes those formats
// with bytes alone. Such an image is made RGBA, with what a sampler reads of the narrow one.
const ALPHA = 0x1906, LUMINANCE = 0x1909, LUMINANCE_ALPHA = 0x190a, FLOAT = 0x1406, HALF_FLOAT = 0x140b

export const isWide = (format: number, type: number): boolean =>
  (format === ALPHA || format === LUMINANCE || format === LUMINANCE_ALPHA) && (type === FLOAT || type === HALF_FLOAT)

/**
 * The texels of `pixels`, laid out as the unpack state of `gl` says, as tight RGBA; or the error of a size that no
 * texture has or that the data does not hold. The sizes are the program's: nothing is made before they are checked.
 */
export function widen (gl: WebGL2RenderingContext, format: number, pixels: ArrayBufferView, width: number, height: number, depth: number, three: boolean): ArrayBufferView | number {
  const channels = format === LUMINANCE_ALPHA ? 2 : 1
  const Kind = pixels instanceof Float32Array ? Float32Array : Uint16Array
  const one = Kind === Float32Array ? 1 : 0x3c00, size = Kind.BYTES_PER_ELEMENT
  const from = new Kind(pixels.buffer as ArrayBuffer, pixels.byteOffset, Math.floor(pixels.byteLength / size))
  const get = (name: number): number => gl.getParameter(name) as number
  const align = get(gl.UNPACK_ALIGNMENT), row = (get(gl.UNPACK_ROW_LENGTH) || width) * channels
  const stride = Math.ceil(row * size / align) * align / size
  const image = (get(gl.UNPACK_IMAGE_HEIGHT) || height) * stride
  const first = get(gl.UNPACK_SKIP_IMAGES) * image + get(gl.UNPACK_SKIP_ROWS) * stride + get(gl.UNPACK_SKIP_PIXELS) * channels
  const side = get(three ? gl.MAX_3D_TEXTURE_SIZE : gl.MAX_TEXTURE_SIZE)
  const deep = three ? Math.max(side, get(gl.MAX_ARRAY_TEXTURE_LAYERS)) : 1
  const sizes: [number, number][] = [[width, side], [height, side], [depth, deep]]
  if (sizes.some(([size, most]) => size < 0 || size > most)) return gl.INVALID_VALUE
  const texels = width * height * depth
  if (texels > 0 && first + (depth - 1) * image + (height - 1) * stride + width * channels > from.length) return gl.INVALID_OPERATION
  const made = new Kind(texels * 4)
  let at = 0
  for (let z = 0; z < depth; z++)
    for (let y = 0; y < height; y++)
      for (let x = 0, i = first + z * image + y * stride; x < width; x++, i += channels, at += 4) {
        const v = from[i] ?? 0, l = format === ALPHA ? 0 : v
        made[at] = l; made[at + 1] = l; made[at + 2] = l
        made[at + 3] = format === ALPHA ? v : format === LUMINANCE_ALPHA ? from[i + 1] ?? 0 : one
      }
  return made
}

/** Runs `call` with the unpack state of tight pixels, and puts the program's back. */
export function tight (gl: WebGL2RenderingContext, call: () => void): void {
  const names = [gl.UNPACK_ALIGNMENT, gl.UNPACK_ROW_LENGTH, gl.UNPACK_SKIP_ROWS, gl.UNPACK_SKIP_PIXELS, gl.UNPACK_IMAGE_HEIGHT, gl.UNPACK_SKIP_IMAGES]
  const were = names.map(n => gl.getParameter(n) as number)
  names.forEach((n, i) => gl.pixelStorei(n, i === 0 ? 4 : 0))
  call()
  names.forEach((n, i) => gl.pixelStorei(n, were[i] as number))
}
