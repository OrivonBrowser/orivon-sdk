/// <reference types="@webgpu/types" />
// Copies and blits WebGPU has no command for: a part of a depth or stencil image, and a 3D image turned over.
import { beforeAll, expect, it, vi } from 'vitest'
import type { Blitter } from '../../src/display/vk/blit.ts'
import { transfer } from '../../src/display/vk/encode-transfer.ts'
import { imageToBuffer, type Frame, type Region } from '../../src/display/vk/transfer.ts'
import { CMD, Reader } from '../../src/display/vk/wire.ts'

beforeAll(() => { vi.stubGlobal('GPUBufferUsage', { COPY_SRC: 4, COPY_DST: 8 }) })

it('reads a part of a stencil image out of the whole of it, which is all WebGPU copies', () => {
  const asked: unknown[] = []
  const rows: number[] = []
  const frame = {
    spend: () => {}, scratch: [], log: () => {},
    device: { createBuffer: () => ({}) },
    encoder: () => ({ copyTextureToBuffer: (_: unknown, __: unknown, size: unknown) => { asked.push(size) }, copyBufferToBuffer: (_: unknown, at: number) => { rows.push(at) } }),
  } as unknown as Frame
  const image = { dim: '2d', width: 64, height: 64, depth: 1, layers: 1, format: { gpu: 'depth24plus-stencil8', stencil: true, block: 1, bytes: 1 } }
  const g: Region = { offset: 0, rowLength: 0, imageHeight: 0, aspect: 4, mip: 0, layer: 0, layers: 1, x: 16, y: 8, z: 0, width: 32, height: 2, depth: 1 }
  imageToBuffer(frame, {} as never, image as never, { gpu: { size: 4096 }, size: 4096 } as never, g)
  expect(asked).toEqual([[64, 64]])
  expect(rows).toEqual([8 * 256 + 16, 9 * 256 + 16])
})

it('draws each slice of a mirrored blit of a 3D image', () => {
  const drawn: [number, number][] = []
  const blitter = { draw: (_: unknown, __: unknown, from: { w: number }, ___: unknown, to: { slice: number }) => { drawn.push([to.slice, from.w]) } } as unknown as Blitter
  const image = { dim: '3d', width: 4, height: 4, depth: 4, layers: 1, format: { gpu: 'rgba8unorm' } }
  const frame = { spend: () => {}, encoder: () => ({}) } as unknown as Frame
  // Source 4 by 4 by 4, destination the same turned over in depth.
  const record = [1, 2, 0, 1, 0, 0, 0, 0, 4, 4, 0, 0, 0, 0, 4, 4, 1, 0, 4, 4, 0]
  transfer(frame, { objects: { images: { get: () => image } }, blitter } as never, CMD.blit, new Reader(new Uint32Array(record)))
  expect(drawn).toEqual([[0, 0.875], [1, 0.625], [2, 0.375], [3, 0.125]])
})
