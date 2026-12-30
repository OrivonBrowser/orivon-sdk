import { describe, expect, it } from 'vitest'
import { time } from '../../src/page/input/keyboard.js'

describe('the time of an input event', () => {
  it('is on the clock of frame callbacks and CLOCK_MONOTONIC', () => {
    expect(time(32)).toBe(Math.round(performance.timeOrigin + 32) >>> 0)
  })
})
