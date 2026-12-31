/// <reference types="@webgpu/types" />
// An image bound that is not what the shader declares costs its own draw, not the device.
import { describe, expect, it } from 'vitest'
import { unlike } from '../../src/display/vk/fits.ts'
import { FORMATS, type Format } from '../../src/display/vk/formats.ts'
import type { View } from '../../src/display/vk/objects.ts'

const view = (vk: number, samples = 1, desc: GPUTextureViewDescriptor = {}): View => {
  const format = FORMATS.get(vk) as Format
  return { image: { format, gpu: { sampleCount: samples } }, desc: { dimension: '2d', ...(format.depth === true ? {} : { format: format.gpu }), ...desc } } as unknown as View
}
const [RGBA8, RGBA8UI, RGBA16UI, D32] = [37, 41, 95, 126]

describe('an image the shader declares otherwise', () => {
  it('is told by its storage format', () => {
    const storageTexture: GPUStorageTextureBindingLayout = { format: 'rgba32uint', access: 'read-only', viewDimension: '2d' }
    expect(unlike(view(RGBA16UI), { storageTexture })).toMatch(/rgba16uint where the shader declares rgba32uint/)
    expect(unlike(view(RGBA16UI), { storageTexture: { ...storageTexture, format: 'rgba16uint' } })).toBeUndefined()
  })
  it('is told by its texels, samples and shape', () => {
    expect(unlike(view(RGBA8UI), { texture: { sampleType: 'float' } })).toMatch(/uint texels where the shader reads float/)
    expect(unlike(view(RGBA8), { texture: { sampleType: 'depth' } })).toMatch(/float texels where the shader reads depth/)
    expect(unlike(view(RGBA8, 4), { texture: { sampleType: 'float' } })).toMatch(/several samples/)
    expect(unlike(view(RGBA8), { texture: { viewDimension: '1d' } })).toMatch(/2d image view/)
  })
  it('may be a depth image read as numbers', () => {
    expect(unlike(view(D32), { texture: { sampleType: 'unfilterable-float' } })).toBeUndefined()
    expect(unlike(view(D32), { texture: { sampleType: 'depth' } })).toBeUndefined()
    expect(unlike(view(RGBA8), { texture: { sampleType: 'unfilterable-float' } })).toBeUndefined()
  })
})
