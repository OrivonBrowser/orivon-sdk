/// <reference types="@webgpu/types" />
// Which buffers of a dispatch must be read from a copy, and which cannot be had at all.
import { describe, expect, it } from 'vitest'
import { aliasesOf, type Use } from '../../src/display/vk/alias.ts'

const one = {} as GPUBuffer
const two = {} as GPUBuffer
const use = (at: string, type: Use['type'], offset: number, buffer = one): Use => ({ at, type, buffer, offset, size: 32 })

describe('one buffer behind two bindings', () => {
  it('reads a copy where another part is written', () => {
    expect(aliasesOf([use('0.0', 'read-only-storage', 0), use('0.2', 'storage', 256), use('0.4', 'uniform', 512)])).toEqual([use('0.0', 'read-only-storage', 0), use('0.4', 'uniform', 512)])
  })
  it('takes two writable parts that do not touch, and buffers apart', () => {
    expect(aliasesOf([use('0.0', 'storage', 0), use('0.2', 'storage', 32), use('0.4', 'uniform', 0, two)])).toEqual([])
  })
  it('cannot have the same bytes writable twice', () => {
    expect(aliasesOf([use('0.0', 'storage', 0), use('1.0', 'storage', 16)])).toBe('clash')
  })
})
