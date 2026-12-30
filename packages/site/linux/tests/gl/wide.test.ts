// ES 2's narrow float images, made RGBA.
import { describe, expect, it } from 'vitest'
import { isWide, widen } from '../../src/display/gl/wide.ts'

const state: Record<number, number> = { 1: 4, 7: 4096, 8: 2048, 9: 256 }
const gl = { UNPACK_ALIGNMENT: 1, UNPACK_ROW_LENGTH: 2, UNPACK_SKIP_ROWS: 3, UNPACK_SKIP_PIXELS: 4, UNPACK_IMAGE_HEIGHT: 5, UNPACK_SKIP_IMAGES: 6, MAX_TEXTURE_SIZE: 7, MAX_3D_TEXTURE_SIZE: 8, MAX_ARRAY_TEXTURE_LAYERS: 9, INVALID_VALUE: 0x501, INVALID_OPERATION: 0x502, getParameter: (n: number) => state[n] ?? 0 } as unknown as WebGL2RenderingContext

describe('narrow float images', () => {
  it('are those of a float and a narrow format', () => {
    expect(isWide(0x1909, 0x140b)).toBe(true)
    expect(isWide(0x1909, 0x1401)).toBe(false)
    expect(isWide(0x1908, 0x1406)).toBe(false)
  })
  it('read as a sampler reads them, with rows aligned', () => {
    // Rows of one half float are padded to four bytes.
    expect(Array.from(widen(gl, 0x1909, new Uint16Array([7, 0, 8, 0]), 1, 2, 1, false) as Uint16Array)).toEqual([7, 7, 7, 0x3c00, 8, 8, 8, 0x3c00])
    expect(Array.from(widen(gl, 0x1906, new Float32Array([0.5]), 1, 1, 1, false) as Float32Array)).toEqual([0, 0, 0, 0.5])
    expect(Array.from(widen(gl, 0x190a, new Float32Array([0.25, 0.5]), 1, 1, 1, false) as Float32Array)).toEqual([0.25, 0.25, 0.25, 0.5])
  })
  it('refuses a size no texture has, or one the data does not hold, before making anything', () => {
    const four = new Uint16Array([1, 2])
    expect(widen(gl, 0x1909, four, 2048, 2048, 1, false)).toBe(0x502)
    expect(widen(gl, 0x1909, four, 0, 0, 1 << 28, true)).toBe(0x501)
    expect(widen(gl, 0x1909, four, 1 << 20, 1 << 20, 1, false)).toBe(0x501)
    expect(widen(gl, 0x1909, four, -1, 1, 1, false)).toBe(0x501)
    expect(widen(gl, 0x1909, four, 3, 1, 1, false)).toBe(0x502)
    expect(widen(gl, 0x1909, four, 2, 1, 1, false)).toHaveLength(8)
    expect(widen(gl, 0x1909, four, 0, 7, 1, false)).toHaveLength(0)
  })
})
