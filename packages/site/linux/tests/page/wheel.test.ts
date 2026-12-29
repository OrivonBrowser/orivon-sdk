// A mouse's notch is told apart from a touchpad's movement by the legacy units.
import { describe, expect, it } from 'vitest'
import { wheelOf } from '../../src/page/input/pointer.js'

describe('the wheel', () => {
  it('counts a notch that a display at 153% reports one unit short', () => {
    expect(wheelOf({ deltaX: 0, deltaY: 119.999996, deltaMode: 0, wheelDeltaX: 0, wheelDeltaY: -119 })).toEqual({ dx: -0, dy: 1, steps: true })
  })
  it('counts whole notches', () => {
    expect(wheelOf({ deltaX: 0, deltaY: -200, deltaMode: 0, wheelDeltaX: 0, wheelDeltaY: 240 })).toEqual({ dx: -0, dy: -2, steps: true })
  })
  it('leaves a touchpad in pixels', () => {
    expect(wheelOf({ deltaX: 0, deltaY: 4, deltaMode: 0, wheelDeltaX: 0, wheelDeltaY: -12 })).toEqual({ dx: 0, dy: 4, steps: false })
  })
})
