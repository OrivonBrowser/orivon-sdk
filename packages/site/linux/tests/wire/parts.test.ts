import { describe, expect, it } from 'vitest'
import { place as placeSurface } from '../../src/display/render/geometry.js'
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

  it('is turned as the picture is drawn, for every transform', () => {
    const [x, y, w, h] = [10, 20, 30, 40]
    for (let transform = 0; transform < 8; transform++) {
      const size = (transform & 1) === 1 ? { width: 100, height: 200 } : { width: 200, height: 100 }
      // The renderer's own map from a pixel of the surface to the pixel of the buffer it shows.
      const content = { kind: 'bitmap', bitmap: null as unknown as ImageBitmap, ...buffer } as const
      const map = placeSurface({ id: 1, content, damage: [], scale: 1, transform, size, input: undefined, opaque: [], below: [], above: [] }, 0, 0, 1)!.map
      const at = (sx: number, sy: number): [number, number] => [map.a * sx + map.b * sy + map.c, map.d * sx + map.e * sy + map.f]
      const [p, q] = [at(x, y), at(x + w, y + h)]
      const want = { x: Math.min(p[0], q[0]), y: Math.min(p[1], q[1]), width: Math.abs(q[0] - p[0]), height: Math.abs(q[1] - p[1]) }
      expect(bufferDamage(one, [], buffer, { ...plain, transform }), `transform ${transform}`).toEqual([want])
    }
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
  it('flips with the offset as it was given', () => {
    const rules: Rules = { width: 100, height: 50, anchorRect: { x: 250, y: 10, width: 10, height: 10 }, anchor: 8, gravity: 8, adjustment: 4, offset: { x: 5, y: 0 }, reactive: false }
    expect(place(rules, { x: 0, y: 0, width: 300, height: 300 }).x).toBe(155)
  })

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
