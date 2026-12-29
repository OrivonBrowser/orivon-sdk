import { expect, test } from 'vitest'
import { cached } from '../../src/display/vk/pipelines.ts'

test('a variant that cannot be made is asked for once, and throws no other out', () => {
  const cache = new Map<string, number>()
  for (let i = 0; i < 64; i++) cached(cache, `k${i}`, () => i)
  let asked = 0
  const ask = (): number => cached(cache, 'bad', () => { asked++; throw new Error('a gather from a swizzled image view') })
  expect(ask).toThrow(/swizzled/)
  expect(ask).toThrow(/swizzled/)
  expect(asked).toBe(1)
  expect(cache.size).toBe(64)
  expect(cache.has('k0')).toBe(true)
})
