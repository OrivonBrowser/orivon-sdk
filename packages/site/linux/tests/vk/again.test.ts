import { afterEach, describe, expect, it, vi } from 'vitest'
import { again, WAITS_MS } from '../../src/display/again.ts'
import { contextReady } from '../../src/display/render/index.ts'

describe('asking again', () => {
  afterEach(() => { vi.useRealTimers() })

  it('waits 0.25, 1 and 3 s, stops at the first answer, and after none asks once only until one comes', async () => {
    vi.useFakeTimers()
    expect(WAITS_MS).toEqual([250, 1000, 3000])
    const at: number[] = []
    const start = Date.now()
    let answer: string | undefined
    const ask = (): string | undefined => { at.push(Date.now() - start); return answer }
    const asked = again()
    const none = asked(ask)
    await vi.advanceTimersByTimeAsync(4250)
    expect(await none).toBeUndefined()
    expect(at).toEqual([0, 250, 1250, 4250])
    expect(await asked(ask)).toBeUndefined()
    expect(at).toHaveLength(5)
    answer = 'card'
    expect(await asked(ask)).toBe('card')
    answer = undefined
    const next = asked(ask)
    await vi.advanceTimersByTimeAsync(4250)
    await next
    expect(at).toHaveLength(10)
  })
})

describe('the display\'s canvas', () => {
  it('is waited for while the browser gives no context, or a lost one', async () => {
    const lost = [undefined, true, false]
    let asked = 0
    const canvas = {
      addEventListener: () => {},
      removeEventListener: () => {},
      getContext: () => { const is = lost[asked++]; return is === undefined ? null : { isContextLost: () => is } }
    } as unknown as OffscreenCanvas
    await contextReady(canvas, again([1, 1, 1]))
    expect(asked).toBe(3)
  })
})
