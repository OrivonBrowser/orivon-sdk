/// <reference types="@webgpu/types" />
// What a draw may not read of the pass it is in.
import { describe, expect, it } from 'vitest'
import { feedsBack, rangeOf, storedImages, type Bound } from '../../src/display/vk/bind.ts'
import { slot, type Image, type Write } from '../../src/display/vk/objects.ts'
import type { Entry, Group } from '../../src/display/vk/layouts.ts'

const image = {} as Image
const groups = [{ entries: [{ type: 'texture', vk: 0, element: 0 }] }] as unknown as Group[]
const bound = (baseMipLevel: number): Bound[] => [{ offsets: [], set: { writes: new Map([[slot(0, 0), { view: { image, desc: { baseMipLevel } } }]]) } } as unknown as Bound]

describe('a texture that is also an attachment', () => {
  it('feeds back where the level read is the level written', () => {
    expect(feedsBack(groups, bound(1), [{ image, mip: 1, layer: 0 }])).toBe(true)
  })
  it('does not where another level is read, as a chain of blurs does', () => {
    expect(feedsBack(groups, bound(0), [{ image, mip: 1, layer: 0 }])).toBe(false)
  })
})

describe('an image a dispatch writes and samples', () => {
  const both = [{ entries: [
    { type: 'texture', vk: 0, element: 0, layout: {} },
    { type: 'storage-texture', vk: 1, element: 0, layout: { storageTexture: { access: 'write-only', format: 'rgba8unorm' } } },
  ] }] as unknown as Group[]
  const sets = (level: number): Bound[] => [{ offsets: [], set: { writes: new Map([[slot(0, 0), { view: { image, desc: { mipLevelCount: 1 } } }], [slot(1, 0), { view: { image, desc: { baseMipLevel: level } } }]]) } } as unknown as Bound]

  it('is refused where the level written is the level sampled, and taken for the next one', () => {
    expect(feedsBack(both, sets(0), storedImages(both, sets(0)))).toBe(true)
    expect(feedsBack(both, sets(1), storedImages(both, sets(1)))).toBe(false)
  })
})

describe('the bytes of a buffer bound', () => {
  const write = (offset: number, size: number): Write => ({ offset, size, buffer: { gpu: { size: 896 }, size: 892 } }) as unknown as Write
  const entry = (type: string, size: number): Entry => ({ type, size }) as unknown as Entry

  it('are as many as the block has in WGSL where the program bound its size in C', () => {
    expect(rangeOf(entry('read-only-storage', 16), write(256, 12)).size).toBe(16)
    expect(rangeOf(entry('uniform', 96), write(0, 84)).size).toBe(96)
    expect(rangeOf(entry('storage', 128), write(768, 124)).size).toBe(128)
  })
  it('are not rounded up where the range holds the block, which a runtime array is measured by', () => {
    expect(rangeOf(entry('storage', 4), write(0, 12)).size).toBe(12)
  })
})
