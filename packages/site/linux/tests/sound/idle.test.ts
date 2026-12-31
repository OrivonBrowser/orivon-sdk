// The page's sound clock: it sleeps after a while with nothing to play, not between two sounds a second apart.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { startSound } from '../../src/sound/page.ts'
import type { ServerToPage } from '../../src/sound/messages.ts'

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('a silence', () => {
  it('leaves the context running for seconds, then lets it sleep', async () => {
    let server: ((m: { data: ServerToPage }) => void) | null = null
    const node = { port: { postMessage: () => {} }, connect: () => {}, disconnect: () => {} }
    vi.stubGlobal('AudioWorkletNode', function () { return node })
    vi.stubGlobal('Worker', function () { return { postMessage: () => {}, terminate: () => {}, set onmessage (f: typeof server) { server = f } } })
    vi.stubGlobal('addEventListener', () => {})
    vi.stubGlobal('removeEventListener', () => {})
    const suspend = vi.fn(async () => {})
    const context = {
      state: 'running', baseLatency: 0, outputLatency: 0, sampleRate: 48000, destination: {},
      audioWorklet: { addModule: async () => {} }, resume: async () => {}, suspend, close: async () => {},
    } as unknown as AudioContext
    vi.useFakeTimers()
    const sound = await startSound({ workletUrl: 'w', workerUrl: 's', context })
    server!({ data: { type: 'busy', busy: true } })
    server!({ data: { type: 'busy', busy: false } })
    vi.advanceTimersByTime(3000)
    expect(suspend).not.toHaveBeenCalled()
    vi.advanceTimersByTime(3000)
    expect(suspend).toHaveBeenCalledTimes(1)
    await sound.close()
  })
})
