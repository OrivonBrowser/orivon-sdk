// Which decoder Worker hears a message: each process has its own, also those a program started, which share its socket.
import { describe, expect, it, vi } from 'vitest'
import type { ToDecoder } from '../../src/display/decoder/protocol.ts'
import { BYTES, Budget, PROGRAM, SLOTS } from '../../src/display/budget.ts'
import { DECODERS_A_PROGRAM, gpuSockets, LINGER_MS, type DecoderWorker } from '../../src/display/gpu.ts'
import type { FromHost, ToHost } from '../../src/seams.ts'

interface Fake extends DecoderWorker { heard: ToDecoder[], ended: boolean }

function page () {
  const workers: Fake[] = []
  const sent: ToHost[] = []
  const gpu = gpuSockets({
    frames: { set: () => {}, watch: () => () => {} },
    log: () => {},
    workerUrl: 'w',
    translatorUrl: 't',
    spawn: () => {
      const w: Fake = { onmessage: null, onerror: null, heard: [], ended: false, postMessage (m) { this.heard.push(m) }, terminate () { this.ended = true } }
      workers.push(w)
      return w
    }
  })
  const port = { onmessage: null as ((e: MessageEvent<FromHost>) => void) | null, postMessage: (m: ToHost) => { sent.push(m) }, close: () => {} }
  gpu.connect(port as unknown as MessagePort, 1)
  return { gpu, workers, sent, say: (data: FromHost) => { port.onmessage?.({ data } as MessageEvent<FromHost>) } }
}

const connections = (w: Fake): number[] => w.heard.flatMap((m) => m.type === 'from' && 'connection' in m.message ? [m.message.connection] : [])
const data = (connection: number): FromHost => ({ type: 'data', connection, bytes: new Uint8Array(1), files: [] })

describe('the decoders of one socket', () => {
  it('are one a process, and each hears its own connections', () => {
    const { say, workers } = page()
    say({ type: 'open', connection: 1, pid: 10 })
    say({ type: 'open', connection: 2, pid: 11 })
    say({ type: 'open', connection: 3, pid: 10 })
    say(data(2))
    say(data(3))
    expect(workers).toHaveLength(2)
    expect(connections(workers[0]!)).toEqual([1, 3, 3])
    expect(connections(workers[1]!)).toEqual([2, 2])
  })

  it('all hear of a memory file that moved', () => {
    const { say, workers } = page()
    say({ type: 'open', connection: 1, pid: 10 })
    say({ type: 'open', connection: 2, pid: 11 })
    say({ type: 'resized', file: 5, size: 64 })
    for (const w of workers) expect(w.heard.at(-1)).toEqual({ type: 'from', message: { type: 'resized', file: 5, size: 64 } })
  })

  it('end with the program, all of them', () => {
    vi.useFakeTimers()
    const { say, workers, gpu } = page()
    say({ type: 'open', connection: 1, pid: 10 })
    say({ type: 'open', connection: 2, pid: 11 })
    gpu.ended(1)
    vi.advanceTimersByTime(LINGER_MS * 10)
    expect(workers.map((w) => w.ended)).toEqual([true, true])
    vi.useRealTimers()
  })
})

describe('the Workers one program may hold', () => {
  const closed = (sent: ToHost[]): number[] => sent.flatMap((m) => m.type === 'close' ? [m.connection] : [])
  const open = (say: (data: FromHost) => void, connection: number): void => { say({ type: 'open', connection, pid: 10 + connection }) }
  const said = (w: Fake, connection: number): void => { w.onmessage?.({ data: { type: 'host', message: { type: 'close', connection } } } as never) }

  it('are one for each of its first processes, and no further one', () => {
    const { say, workers, sent } = page()
    for (let c = 1; c <= DECODERS_A_PROGRAM + 3; c++) open(say, c)
    expect(workers).toHaveLength(DECODERS_A_PROGRAM)
    expect(closed(sent)).toEqual([9, 10, 11])
    expect(DECODERS_A_PROGRAM).toBeLessThan(SLOTS)
  })

  it('are made room for by ending one that is only kept', () => {
    const { say, workers, sent } = page()
    for (let c = 1; c <= DECODERS_A_PROGRAM; c++) open(say, c)
    said(workers[0]!, 1)
    open(say, 20)
    expect(closed(sent)).toEqual([1])
    expect(workers[0]!.ended).toBe(true)
    expect(workers).toHaveLength(DECODERS_A_PROGRAM + 1)
  })

  it('stays with a process that closes a connection twice and opens another within the second', () => {
    vi.useFakeTimers()
    const { say, workers } = page()
    say({ type: 'open', connection: 1, pid: 10 })
    said(workers[0]!, 1)
    said(workers[0]!, 1)
    say({ type: 'open', connection: 2, pid: 10 })
    vi.advanceTimersByTime(LINGER_MS * 10)
    expect(workers[0]!.heard.map((m) => m.type)).not.toContain('end')
    expect(workers[0]!.ended).toBe(false)
    vi.useRealTimers()
  })
})

describe('what the processes of one program hold together', () => {
  it('is bounded for the program, and for the page, and given back with a process that ends', () => {
    const shared = new ArrayBuffer(BYTES)
    const first = new Budget(shared, 0, 0), second = new Budget(shared, 1, 0), other = new Budget(shared, 2, 1)
    for (const what of ['contexts', 'kib', 'vulkan'] as const) {
      expect(first.take(what, PROGRAM[what])).toBe(true)
      expect(second.take(what, 1)).toBe(false)
      expect(second.programFull(what)).toBe(true)
      expect(other.take(what, 1)).toBe(true)
      Budget.reclaim(shared, 0, 0)
      expect(second.take(what, 1)).toBe(true)
      expect(first.total(what)).toBe(2)
      second.give(what, 1)
      other.give(what, 1)
      expect(first.total(what)).toBe(0)
    }
  })
})

describe('a connection its decoder closed', () => {
  it('is forgotten: what still comes for it goes back to the program', () => {
    const { say, workers, sent } = page()
    say({ type: 'open', connection: 1, pid: 10 })
    workers[0]!.onmessage?.({ data: { type: 'host', message: { type: 'close', connection: 1 } } } as never)
    say({ type: 'data', connection: 1, bytes: new Uint8Array(1), files: [{ kind: 'memory', file: 4 } as never] })
    expect(sent.at(-1)).toEqual({ type: 'release', file: 4 })
    expect(connections(workers[0]!)).toEqual([1])
  })
})
