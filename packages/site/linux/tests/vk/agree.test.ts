import { describe, expect, it } from 'vitest'
import { otherwise, signsOf, widthsOf } from '../../src/display/vk/agree.ts'
import { FORMATS } from '../../src/display/vk/formats.ts'
import type { EntryPoint } from '../../src/display/vk/naga.ts'

const stage = (passed: number[]): EntryPoint => ({ name: 'main', stage: 'vertex', workgroup: [0, 0, 0], used: [], written: [], passed })

describe('what WebGPU wants the parts of a pipeline to agree about', () => {
  it('tells the vertex stage how the fragment stage reads a value, where the two say otherwise', () => {
    // Location 0 smooth in both, 1 flat to smooth, 2 not handed on at all.
    expect(otherwise(stage([0, 4, 1, 1, 2, 20]), stage([0, 4, 1, 1, 2, 1, 2, 4, 1]))).toEqual([1, 1])
    expect(otherwise(stage([0, 4, 1]), stage([0, 4, 1]))).toEqual([])
  })
  it('tells the fragment stage how many components it is handed', () => {
    expect(widthsOf(stage([0, 4, 1, 3, 2, 20]))).toEqual([0, 4, 3, 2])
  })
  it('tells the fragment stage which attachments hold signed integers', () => {
    expect(signsOf([FORMATS.get(37), FORMATS.get(41), undefined, FORMATS.get(42)])).toEqual([1, 0, 3, 1])
  })
})
