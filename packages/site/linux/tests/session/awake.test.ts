import { describe, expect, it, vi } from 'vitest'
import { pageHost } from '../../src/session/page/host.js'

describe('keeping the screen awake', () => {
  it('holds one lock however often the tab was seen before the answer, and lets it go', async () => {
    const locks: { release: ReturnType<typeof vi.fn> }[] = []
    let look = (): void => {}
    const window = {
      document: { visibilityState: 'visible', addEventListener: (_: string, listener: () => void) => { look = listener }, removeEventListener: () => {} },
      navigator: { wakeLock: { request: async () => { const lock = { release: vi.fn(async () => {}) }; locks.push(lock); return lock } } },
      matchMedia: () => ({ matches: false, addEventListener: () => {} })
    }
    const host = pageHost(window as unknown as Window & typeof globalThis, {} as Parameters<typeof pageHost>[1], () => true)
    const release = host.keepAwake()
    look()
    await new Promise((resolve) => { setTimeout(resolve, 0) })
    release()
    expect(locks.map((lock) => lock.release.mock.calls.length)).toEqual([1, 1])
  })
})
