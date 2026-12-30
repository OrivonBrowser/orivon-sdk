/// <reference types="@webgpu/types" />
// Vertex attributes that start past their binding's stride, which WebGPU does not take.
import { describe, expect, it } from 'vitest'
import { shifted } from '../../src/display/vk/pipelines.ts'

const attribute = (shaderLocation: number, offset: number): GPUVertexAttribute => ({ shaderLocation, offset, format: 'float32x3' })
const layout = (arrayStride: number, ...offsets: number[]): GPUVertexBufferLayout => ({ arrayStride, attributes: offsets.map((at, n) => attribute(n, at)) })
const offsets = (l: GPUVertexBufferLayout | null | undefined): number[] => [...l?.attributes ?? []].map(a => a.offset)

describe('attributes past the stride', () => {
  it('are moved back and the buffer bound further on', () => {
    const layouts = [layout(12, 64), layout(16, 0), null]
    expect(shifted(layouts).map(f => f.shift)).toEqual([64, 0])
    expect(offsets(layouts[0])).toEqual([0])
  })
  it('are read through a slot of their own where others of the binding stay', () => {
    const layouts = [layout(16, 0, 160), layout(16, 0)]
    expect(shifted(layouts)).toEqual([{ slot: 0, from: 0, shift: 0 }, { slot: 2, from: 0, shift: 160 }, { slot: 1, from: 1, shift: 0 }])
    expect([offsets(layouts[0]), offsets(layouts[2])]).toEqual([[0], [0]])
  })
  it('are left where no move brings them in, or no slot is free', () => {
    expect(shifted([layout(8, 0)])).toEqual([{ slot: 0, from: 0, shift: 0 }])
    const full = [layout(16, 0, 160)]
    expect(shifted(full, 1)).toEqual([{ slot: 0, from: 0, shift: 0 }])
    expect(offsets(full[0])).toEqual([0, 160])
  })
})
