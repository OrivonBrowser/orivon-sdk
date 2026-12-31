/// <reference types="@webgpu/types" />
// The row under a texel buffer's texels, which tells a shader how many there are (gpu/vk/naga/src/reads.rs reads it).
import { describe, expect, it, vi } from 'vitest'
import { fill } from '../../src/display/vk/texel.ts'
import type { BufferView } from '../../src/display/vk/objects.ts'
import type { Frame } from '../../src/display/vk/transfer.ts'

vi.stubGlobal('GPUTextureUsage', { COPY_DST: 2, TEXTURE_BINDING: 4 })

function filled (count: number, bytes: number, most = 8192) {
  const logs: string[] = []
  let height = 0
  let row: { y: number, bytes: Uint8Array } | undefined
  const device = {
    limits: { maxTextureDimension2D: most },
    createTexture: (d: { size: number[] }) => { height = d.size[1]!; return { createView: () => ({}) } },
    queue: { writeTexture: (to: { origin: number[] }, data: Uint8Array) => { row = { y: to.origin[1]!, bytes: data } } },
  }
  const frame = { device, filled: new Set(), log: (text: string) => { logs.push(text) } } as unknown as Frame
  const view = { buffer: { gpu: {} }, format: { gpu: 'rgba8unorm', bytes }, offset: 0, range: count * bytes } as unknown as BufferView
  fill(frame, { copyBufferToTexture: () => {} } as unknown as GPUCommandEncoder, view)
  // As the shader does: the full rows, and a bit for each texel whose first bytes are not zero.
  let read = (height - 2) * 4096
  for (let k = 0; k < 13; k++) if (row !== undefined && row.bytes[k * bytes] !== 0) read += 1 << k
  return { height, y: row?.y, read, logs }
}

describe('the length of a texel buffer', () => {
  it.each([1, 7, 4095, 4096, 4097, 8192, 70001])('is told below its %i texels', count => {
    for (const bytes of [1, 4, 16]) expect(filled(count, bytes)).toEqual({ height: Math.ceil(count / 4096) + 1, y: Math.ceil(count / 4096), read: count, logs: [] })
  })
  it('is said to be wrong where the card has no row left', () => {
    const { height, y, logs } = filled(4096 * 4, 4, 4)
    expect([height, y, logs.length]).toEqual([4, undefined, 1])
  })
})
