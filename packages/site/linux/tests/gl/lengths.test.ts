import { describe, expect, it } from 'vitest'
import { size } from '../../src/display/gl/calls-get.js'

describe('a length GL is asked for', () => {
  it('counts bytes, not characters, and the one that ends the string', () => {
    expect(size('// Bærentzen “wireframe”')).toBe(Buffer.byteLength('// Bærentzen “wireframe”') + 1)
    expect(size('')).toBe(0)
    expect(size(null)).toBe(0)
  })
})
