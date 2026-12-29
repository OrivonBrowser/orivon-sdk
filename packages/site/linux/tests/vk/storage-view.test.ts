// A view of every level of an image, bound as a storage image: Vulkan reads and writes its first, WebGPU takes a view of one.
import { describe, expect, it } from 'vitest'
import { Objects, type View } from '../../src/display/vk/objects.ts'

describe('a storage image view of several levels', () => {
  it('is bound as a view of its first level, made once', () => {
    const made: GPUTextureViewDescriptor[] = []
    const image = { gpu: { createView: (d: GPUTextureViewDescriptor) => { made.push(d); return {} } }, dim: '2d', format: { sample: 'float' } }
    const view = { image, desc: { baseMipLevel: 2, mipLevelCount: 5 }, swizzle: 0 } as unknown as View
    const first = Objects.prototype.storageView.call({}, view)
    expect(Objects.prototype.storageView.call({}, view)).toBe(first)
    expect(made).toEqual([{ baseMipLevel: 2, mipLevelCount: 1, aspect: 'all' }])
  })
})
