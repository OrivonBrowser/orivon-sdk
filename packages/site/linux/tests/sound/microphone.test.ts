// The page's microphone: taken when a program records, and taken again from another device when the one in use ends.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { startSound } from '../../src/sound/page.ts'
import type { PageToServer, ServerToPage } from '../../src/sound/messages.ts'

const later = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 10))

afterEach(() => { vi.unstubAllGlobals() })

describe('a microphone that goes away', () => {
  it('is replaced while a program records, and left alone once none does', async () => {
    const told: PageToServer[] = []
    let server: ((m: { data: ServerToPage }) => void) | null = null
    const tracks: { end: () => void, stopped: boolean }[] = []
    const getUserMedia = vi.fn(async () => {
      const ended: (() => void)[] = []
      const one = { stopped: false, end: () => { ended.forEach(f => { f() }) } }
      tracks.push(one)
      const track = { stop: () => { one.stopped = true }, getSettings: () => ({}), addEventListener: (_: string, f: () => void) => { ended.push(f) } }
      return { getTracks: () => [track], getAudioTracks: () => [track] }
    })
    const node = { port: { postMessage: () => {} }, connect: () => {}, disconnect: () => {} }
    vi.stubGlobal('AudioWorkletNode', function () { return node })
    vi.stubGlobal('Worker', function () {
      return { postMessage: (m: PageToServer) => { told.push(m) }, terminate: () => {}, set onmessage (f: typeof server) { server = f } }
    })
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
    vi.stubGlobal('addEventListener', () => {})
    vi.stubGlobal('removeEventListener', () => {})
    const context = {
      state: 'running', baseLatency: 0.01, outputLatency: 0.01, sampleRate: 48000, destination: {},
      audioWorklet: { addModule: async () => {} }, resume: async () => {}, suspend: async () => {}, close: async () => {},
      createMediaStreamSource: () => ({ connect: () => {}, disconnect: () => {} }),
    } as unknown as AudioContext
    const sound = await startSound({ workletUrl: 'w', workerUrl: 's', context })
    const tell = (data: ServerToPage): void => { server!({ data }) }
    tell({ type: 'record', on: true })
    await later()
    tracks[0]!.end()
    await later()
    expect(getUserMedia).toHaveBeenCalledTimes(2)
    expect(tracks[0]!.stopped).toBe(true)
    expect(told.filter(m => m.type === 'microphone')).toHaveLength(2)
    tell({ type: 'record', on: false })
    tracks[1]!.end()
    await later()
    expect(getUserMedia).toHaveBeenCalledTimes(2)
    await sound.close()
  })
})

describe('a computer with no microphone', () => {
  it('is told apart from a refusal', async () => {
    const told: PageToServer[] = []
    let server: ((m: { data: ServerToPage }) => void) | null = null
    const node = { port: { postMessage: () => {} }, connect: () => {}, disconnect: () => {} }
    vi.stubGlobal('AudioWorkletNode', function () { return node })
    vi.stubGlobal('Worker', function () {
      return { postMessage: (m: PageToServer) => { told.push(m) }, terminate: () => {}, set onmessage (f: typeof server) { server = f } }
    })
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => { throw Object.assign(new Error('none'), { name: 'NotFoundError' }) } } })
    vi.stubGlobal('addEventListener', () => {})
    vi.stubGlobal('removeEventListener', () => {})
    const context = { state: 'running', sampleRate: 48000, baseLatency: 0, outputLatency: 0, destination: {}, audioWorklet: { addModule: async () => {} }, resume: async () => {}, suspend: async () => {} }
    const sound = await startSound({ workletUrl: 'w', workerUrl: 's', context: context as unknown as AudioContext })
    server!({ data: { type: 'record', on: true } as ServerToPage })
    await later()
    expect(told.find((m) => m.type === 'microphone')).toMatchObject({ granted: false, missing: true })
    await sound.close()
  })
})
