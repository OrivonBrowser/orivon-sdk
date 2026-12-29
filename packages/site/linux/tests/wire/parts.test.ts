import { describe, expect, it } from 'vitest'
import { bufferDamage } from '../../src/display/wire/damage.js'
import { type Rules, place } from '../../src/display/wire/positioner.js'
import { subtract } from '../../src/display/wire/region.js'

describe('damage', () => {
  const buffer = { width: 200, height: 100 }
  const plain = { scale: 1, transform: 0, source: null, destination: null }
  const one = [{ x: 10, y: 20, width: 30, height: 40 }]

  it('is scaled into the buffer and kept inside it', () => {
    expect(bufferDamage(one, [], buffer, { ...plain, scale: 2 })).toEqual([{ x: 20, y: 40, width: 60, height: 60 }])
  })

  it('is turned as the buffer is', () => {
    // A buffer turned by 90 degrees shows the surface's (x, y) at (height - y, x), the surface being 100x200.
    expect(bufferDamage(one, [], buffer, { ...plain, transform: 1 })).toEqual([{ x: 140, y: 10, width: 40, height: 30 }])
  })

  it('follows a source rectangle and a destination size', () => {
    const viewport = { ...plain, source: { x: 100, y: 0, width: 100, height: 100 }, destination: { width: 50, height: 50 } }
    expect(bufferDamage(one, [], buffer, viewport)).toEqual([{ x: 120, y: 40, width: 60, height: 60 }])
  })
})

describe('a region', () => {
  it('leaves the four parts around what is taken away', () => {
    const parts = subtract({ x: 0, y: 0, width: 10, height: 10 }, { x: 3, y: 3, width: 4, height: 4 })
    expect(parts.reduce((sum, r) => sum + r.width * r.height, 0)).toBe(84)
  })
})

describe('a positioner', () => {
  const rules: Rules = { width: 100, height: 50, anchorRect: { x: 90, y: 0, width: 10, height: 10 }, anchor: 8, gravity: 8, adjustment: 0, offset: { x: 0, y: 0 }, reactive: false }
  const bounds = { x: 0, y: 0, width: 150, height: 40 }

  it('leaves a popup where it asked when nothing is allowed', () => {
    expect(place(rules, bounds)).toEqual({ x: 100, y: 10, width: 100, height: 50 })
  })
  it('flips, then slides, then resizes', () => {
    expect(place({ ...rules, adjustment: 4 }, bounds).x).toBe(100)
    expect(place({ ...rules, adjustment: 4 }, { ...bounds, x: -100, width: 290 }).x).toBe(-10)
    expect(place({ ...rules, adjustment: 1 }, bounds).x).toBe(50)
    expect(place({ ...rules, adjustment: 32 }, bounds)).toMatchObject({ y: 10, height: 30 })
  })
})
