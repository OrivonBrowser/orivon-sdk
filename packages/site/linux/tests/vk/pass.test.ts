/// <reference types="@webgpu/types" />
// The attachments of a pass, as WebGPU is told of them.
import { describe, expect, it } from 'vitest'
import { readPass, resolvable } from '../../src/display/vk/pass.ts'
import type { Format } from '../../src/display/vk/formats.ts'
import { Reader } from '../../src/display/vk/wire.ts'
import type { View } from '../../src/display/vk/objects.ts'

/** A pass of 32 by 32 with one colour attachment, loaded and stored, and no depth. */
const words = (): Reader => new Reader(new Uint32Array([32, 32, 0, 0, 32, 32, 1, 7, 0, 0, 0, 0, 0, 0, 0, 0]))

describe('a colour attachment', () => {
  it('that is a slice of a 3D image is named by its depth, in a 3D view', () => {
    const made: GPUTextureViewDescriptor[] = []
    const gpu = { createView: (d: GPUTextureViewDescriptor) => { made.push(d); return {} } }
    const view = { image: { gpu, dim: '3d', format: { sample: 'float' } }, desc: { format: 'rgba8unorm', dimension: '2d', baseArrayLayer: 2, baseMipLevel: 0 } } as unknown as View
    const pass = readPass(words(), { views: { get: () => view } } as never, () => ({}) as GPUTextureView)
    expect([...pass.descriptor.colorAttachments][0]).toMatchObject({ depthSlice: 2 })
    expect(made[0]).toMatchObject({ dimension: '3d' })
  })
})

describe('a depth attachment', () => {
  it('in the read-only layout has no load and store, so that it can be sampled in the same pass', () => {
    const view = { image: { gpu: { createView: () => ({}) }, dim: '2d', samples: 1, format: { depth: true, gpu: 'depth32float' } }, desc: {} } as unknown as View
    const reader = new Reader(new Uint32Array([32, 32, 0, 0, 32, 32, 0, 9, 1, 0xffffffff, 0, 1, 0xffffffff, 0]))
    const pass = readPass(reader, { views: { get: () => view }, textureView: () => ({}) } as never, () => ({}) as GPUTextureView)
    expect(pass.descriptor.depthStencilAttachment).toMatchObject({ depthReadOnly: true })
    expect(pass.descriptor.depthStencilAttachment).not.toHaveProperty('depthLoadOp')
  })
})

describe('a depth attachment in one of the two mixed layouts', () => {
  const view = { image: { gpu: { createView: () => ({}) }, dim: '2d', samples: 1, format: { depth: true, stencil: true, gpu: 'depth24plus-stencil8' } }, desc: {} } as unknown as View
  const pass = (depthStore: number, stencilStore: number) => readPass(new Reader(new Uint32Array([32, 32, 0, 0, 32, 32, 0, 9, 0, depthStore, 0, 1, stencilStore, 0])), { views: { get: () => view }, textureView: () => ({}) } as never, () => ({}) as GPUTextureView)

  it('keeps the other aspect writable, and only that one is what no draw may sample', () => {
    const made = pass(0xffffffff, 0)
    expect(made.descriptor.depthStencilAttachment).toMatchObject({ depthReadOnly: true, stencilLoadOp: 'clear' })
    expect(made.descriptor.depthStencilAttachment).not.toHaveProperty('stencilReadOnly')
    expect(made.written.map(w => w.aspect)).toEqual(['stencil'])
    expect(pass(0, 0xffffffff).written.map(w => w.aspect)).toEqual(['depth'])
  })
})

describe('a clear value WebGPU cannot take', () => {
  const nan = 0x7fc00000, infinite = 0x7f800000
  const pass = (load: number): GPURenderPassColorAttachment => {
    const view = { image: { gpu: { createView: () => ({}) }, dim: '2d', format: { sample: 'float' } }, desc: {} } as unknown as View
    const reader = new Reader(new Uint32Array([32, 32, 0, 0, 32, 32, 1, 7, 0, load, 0, nan, infinite, 0, 0, 0]))
    return [...readPass(reader, { views: { get: () => view }, textureView: () => ({}) } as never, () => ({}) as GPUTextureView).descriptor.colorAttachments][0] as GPURenderPassColorAttachment
  }
  it('is made finite where it clears', () => {
    expect(pass(1).clearValue).toEqual([0, 3.4028234e38, 0, 0])
  })
  it('is not given where the attachment is loaded', () => {
    expect(pass(0)).not.toHaveProperty('clearValue')
  })
})

describe('what WebGPU resolves', () => {
  it('is float samples, and not 32-bit ones or integers', () => {
    expect(['rgba8unorm', 'rgba32float', 'rg8sint'].map(gpu => resolvable({ gpu, sample: gpu === 'rg8sint' ? 'sint' : 'float', bytes: 4, block: 1 } as Format))).toEqual([true, false, false])
  })
})
