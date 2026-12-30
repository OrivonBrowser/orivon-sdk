/// <reference types="@webgpu/types" />
// A valid program may ask a pipeline for what WebGPU has not: that pipeline is refused, the connection goes on.
import { describe, expect, it } from 'vitest'
import { Pipelines } from '../../src/display/vk/pipelines.ts'
import { ProtocolError, Reader } from '../../src/display/vk/wire.ts'

const device = { limits: { maxVertexBuffers: 8 } } as unknown as GPUDevice
const objects = { pipelineLayouts: { get: () => [] }, shaders: { get: () => new Uint32Array(1) } } as never
const make = new Pipelines(device, objects, () => Promise.reject(new Error('not reached')))

const name = [0x6e69616d, 0, 0, 0, 0, 0, 0, 0]
const float = 0
/** The words of OP_GRAPHICS_PIPELINE after its id (gpu/vk/pipeline.c). */
function words (with_: { topology?: number, binding?: number, attribute?: number, factor?: number, color?: number }): Reader {
  const binding = with_.binding === undefined ? [0] : [1, with_.binding, 16, 0]
  const attribute = with_.attribute === undefined ? [0] : [1, 0, 0, with_.attribute, 0]
  return new Reader(new Uint32Array([1, 2, ...name, 0, 3, ...name, 0, ...binding, ...attribute,
    with_.topology ?? 3, 0, 0, 0, float, float, float, 0, 0, 1, 0xffffffff, 0, 0, 0, 0, 7, 0,
    1, with_.color ?? 37, 1, with_.factor ?? 1, 0, 0, 1, 0, 0, 0xf]))
}

describe('a pipeline WebGPU cannot make', () => {
  it.each([
    ['a blend factor of a second source', { factor: 15 }, /dual source blending/],
    ['a vertex binding past the last', { binding: 9 }, /vertex binding 9/],
    ['a vertex format', { binding: 0, attribute: 999 }, /vertex format 999/],
    ['an adjacency topology', { topology: 6 }, /adjacency/],
    ['an attachment format', { color: 999 }, /format 999/]
  ])('%s', async (_what, asked, said) => {
    const error = await make.graphics(words(asked)).then(() => undefined, (e: unknown) => e as Error)
    expect(error).not.toBeInstanceOf(ProtocolError)
    expect(error?.message).toMatch(said)
  })
})
