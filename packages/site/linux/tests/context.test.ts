import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRenderer } from '../src/display/render/index.js'
import { LONGEST_MS, NOT_BACK, NO_WEBGL, watchContext } from '../src/display/render/context.js'

const event = (name: string): Event => new Event(name, { cancelable: true })

describe('a lost graphics context', () => {
  afterEach(() => { vi.useRealTimers() })

  it('is kept for coming back, and drawn again when it does', () => {
    vi.useFakeTimers()
    const canvas = new EventTarget(), restored = vi.fn(), warn = vi.fn()
    watchContext(canvas, restored, warn)
    const lost = event('webglcontextlost')
    canvas.dispatchEvent(lost)
    expect(lost.defaultPrevented).toBe(true)
    canvas.dispatchEvent(event('webglcontextrestored'))
    vi.advanceTimersByTime(2 * LONGEST_MS)
    expect(restored).toHaveBeenCalledTimes(1)
    expect(warn).not.toHaveBeenCalled()
  })

  it('is said once it does not come back, and not after the watch ends', () => {
    vi.useFakeTimers()
    const canvas = new EventTarget(), warn = vi.fn()
    const end = watchContext(canvas, () => {}, warn)
    canvas.dispatchEvent(event('webglcontextlost'))
    vi.advanceTimersByTime(LONGEST_MS)
    expect(warn).toHaveBeenCalledWith(NOT_BACK)
    // Loading the page again does not help once the browser took WebGL from the site.
    expect(NOT_BACK).toContain('close the browser and start it again')
    canvas.dispatchEvent(event('webglcontextlost'))
    end()
    vi.advanceTimersByTime(LONGEST_MS)
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('a browser that gives no WebGL2 at all is told to the person with what to do', () => {
    const canvas = Object.assign(new EventTarget(), { getContext: () => null }) as unknown as OffscreenCanvas
    expect(() => createRenderer(canvas)).toThrow(NO_WEBGL)
    expect(NO_WEBGL).toContain('wait two minutes and load the page again')
    expect(NO_WEBGL).toContain('close the browser and start it again')
  })
})
