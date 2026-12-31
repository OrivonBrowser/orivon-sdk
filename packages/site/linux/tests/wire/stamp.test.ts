import { afterEach, describe, expect, it, vi } from 'vitest'
import { time } from '../../src/page/input/keyboard.js'

const KEY = Symbol.for('orivon.shim.computer-start')
const realm = globalThis as unknown as Record<symbol, unknown>

describe('the time of an input event', () => {
  afterEach(() => { delete realm[KEY]; vi.resetModules() })

  it('counts from the epoch with a runtime that names no start', () => {
    expect(time(32)).toBe(Math.round(performance.timeOrigin + 32) >>> 0)
  })

  it('is on the monotonic clock of the programs, which counts from the start the runtime names', () => {
    realm[KEY] = { started: performance.timeOrigin - 1000 }
    expect(time(32)).toBe(1032)
  })

  it('is so in a Worker that was told the start', async () => {
    const { steady, tellStarted } = await import('../../src/steady.js')
    tellStarted(performance.timeOrigin - 5000)
    expect(Math.round(steady(7))).toBe(5007)
  })
})
