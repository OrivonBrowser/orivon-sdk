// A program that is killed with frames drawn and not shown: its decoder Worker goes, and the frames with it.
import { describe, expect, it } from 'vitest'
import { gpuSockets, type DecoderWorker } from '../../src/display/gpu.ts'
import { Frames } from '../../src/display/wire/types.ts'
import type { FromDecoder, ToDecoder } from '../../src/display/decoder/protocol.ts'

describe('a decoder that goes', () => {
  it('takes the frames nothing showed with it', () => {
    const frames = new Frames()
    let closed = 0
    const highs: number[] = []
    let worker: DecoderWorker | undefined
    const gpu = gpuSockets({
      frames, log: () => {}, workerUrl: '', translatorUrl: '',
      spawn: () => (worker = { onmessage: null, onerror: null, terminate: () => {}, postMessage: (message: ToDecoder) => { if (message.type === 'start') highs.push(...message.highs) } }),
    })
    const port = { onmessage: null as ((event: MessageEvent) => void) | null, postMessage: () => {}, close: () => {} }
    gpu.connect(port as unknown as MessagePort, 1)
    port.onmessage?.({ data: { type: 'open', connection: 1, pid: 1 } } as MessageEvent)
    const tokens = [1, 2, 3].map(n => highs[0]! * 2 ** 32 + n)
    for (const token of tokens) worker?.onmessage?.({ data: { type: 'frame', token, bitmap: { width: 640, height: 480, close: () => { closed++ } } } } as unknown as MessageEvent<FromDecoder>)
    expect(tokens.every(token => frames.has(token))).toBe(true)
    gpu.ended(1)
    expect(tokens.some(token => frames.has(token))).toBe(false)
    expect(closed).toBe(3)
  })
})
