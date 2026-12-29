// A paste of any size arrives whole, through a reader that keeps the host's bounds on a pipe written from a port.
import { describe, expect, it, vi } from 'vitest'
import { Data } from '../../src/display/wire/data.js'
import { writeAll } from '../../src/display/wire/paste.js'

/** As the host reads it: more than `MOST` posted and not taken, and the pipe is closed. */
const MOST = 16 * 1024 * 1024
const WINDOW = 1024 * 1024

function reader (port: MessagePort): Promise<{ size: number, most: number, refused: boolean }> {
  return new Promise(resolve => {
    let size = 0
    let waiting = 0
    let most = 0
    port.onmessage = ({ data }: { data: unknown }) => {
      if (data === null) { setImmediate(() => { resolve({ size, most, refused: false }); port.close() }); return }
      const piece = data as Uint8Array
      waiting += piece.byteLength
      most = Math.max(most, waiting)
      if (waiting > MOST) { port.postMessage(false); resolve({ size, most, refused: true }); return }
      // The program reads a turn later.
      setImmediate(() => {
        size += piece.byteLength
        waiting -= piece.byteLength
        port.postMessage(piece.byteLength)
      })
    }
  })
}

const content = (length: number): Uint8Array => {
  const bytes = new Uint8Array(length)
  for (let i = 0; i < length; i += 4093) bytes[i] = 1 + (i % 251)
  return bytes
}

describe('a paste from outside', () => {
  it('of 100 MB arrives whole, never more than 1 MiB ahead of the program', async () => {
    const bytes = content(100_000_000)
    const report = vi.fn()
    const data = new Data({ report } as never, { offered: () => {}, outside: { types: ['text/plain'], read: async () => bytes } })
    data.outside()
    const { port1, port2 } = new MessageChannel()
    const got = reader(port1)
    data.clipboard.current?.send('text/plain', port2)
    const { size, most, refused } = await got
    expect(refused).toBe(false)
    expect(size).toBe(bytes.byteLength)
    expect(most).toBeLessThanOrEqual(WINDOW + 65_536)
    expect(report).not.toHaveBeenCalled()
  }, 60_000)

  it('ends when the program takes nothing for a minute, and says so', () => {
    vi.useFakeTimers()
    const posted: unknown[] = []
    const port = { postMessage: (m: unknown) => { posted.push(m) }, close: vi.fn(), addEventListener: () => {}, onmessage: null }
    const gaveUp = vi.fn()
    writeAll(port as unknown as MessagePort, content(3 * WINDOW), gaveUp)
    expect(posted).toHaveLength(16)
    vi.advanceTimersByTime(60_000)
    expect(gaveUp).toHaveBeenCalledOnce()
    expect(posted.at(-1)).toBeNull()
    expect(port.close).toHaveBeenCalledOnce()
    vi.useRealTimers()
  })
})

describe('a copy read for the browser', () => {
  it('is not cut while the program goes on writing, however long it takes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    let read: ((type: string) => Promise<Uint8Array>) | undefined
    const data = new Data({ report: () => {} } as never, { offered: (_types: string[], from: typeof read) => { read = from }, outside: undefined } as never)
    let writer: MessagePort | undefined
    data.clipboard.set({ types: ['text/plain'], send: (_type, to) => { writer = to }, cancel: () => {} }, true)
    const got = (read as NonNullable<typeof read>)('text/plain')
    const port = writer as MessagePort
    const pieces = async (piece: Uint8Array | null): Promise<void> => {
      port.postMessage(piece)
      // A message between ports arrives on the real loop.
      await new Promise((resolve) => { setImmediate(resolve) })
      await new Promise((resolve) => { setImmediate(resolve) })
      await new Promise((resolve) => { setImmediate(resolve) })
    }
    for (let i = 0; i < 4; i++) { await pieces(new Uint8Array(3)); await vi.advanceTimersByTimeAsync(8000) }
    await pieces(null)
    expect((await got).byteLength).toBe(12)
    port.close()
    vi.useRealTimers()
  })
})
