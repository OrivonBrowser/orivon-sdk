import { expect, test } from 'vitest'
import { aliasesOf, type Use } from '../../src/display/vk/alias.ts'

test('a block past the end of its buffer has a copy', () => {
  const buffer = {} as GPUBuffer
  const use: Use = { at: '0.0', buffer, offset: 0, size: 16, type: 'read-only-storage', least: 8192 }
  expect(aliasesOf([use])).toEqual([use])
  expect(aliasesOf([{ ...use, size: 8192 }])).toEqual([])
  expect(aliasesOf([{ ...use, type: 'storage' }])).toHaveLength(1)
})
