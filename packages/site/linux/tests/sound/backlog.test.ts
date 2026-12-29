// A record stream that a program never reads: the server keeps the newest samples up to the stream's limit and sends no
// more until the kernel says the program has read, so nothing grows on the way to the program.
import { afterEach, describe, expect, it } from 'vitest'
import { SoundServer } from '../../src/sound/server/server.ts'
import { frame } from '../../src/sound/server/framing.ts'
import { Writer, props } from '../../src/sound/server/tagstruct.ts'
import { CMD, LIMIT, NONE } from '../../src/sound/server/protocol.ts'
import { capture } from '../../src/sound/mix.ts'

const servers: SoundServer[] = []
afterEach(() => { for (const s of servers.splice(0)) s.close() })

function recording (maxlength: number, fragsize: number) {
  const server = new SoundServer({ worklet: () => {}, page: () => {}, warn: () => {} })
  servers.push(server)
  server.context(48000, 0.02, 'running')
  const got = { bytes: 0, last: 0, reports: 0 }
  const port = {
    onmessage: null as ((e: MessageEvent) => void) | null,
    postMessage: (m: { type: string, bytes?: Uint8Array, report?: boolean }) => {
      if (m.type !== 'data' || m.bytes === undefined) return
      got.bytes += m.bytes.length
      got.last = m.bytes.length
      if (m.report === true) got.reports += 1
    },
  }
  server.connect(port as unknown as MessagePort, 7)
  const tell = (data: unknown): void => { port.onmessage?.({ data } as MessageEvent) }
  const command = (code: number, tag: number, w: Writer): void => {
    tell({ type: 'data', connection: 1, bytes: frame(NONE, new Uint8Array([...new Writer().u32(code).u32(tag).done(), ...w.done()])), files: [] })
  }
  tell({ type: 'open', connection: 1, pid: 1 })
  command(CMD.auth, 1, new Writer().u32(35).arbitrary(new Uint8Array(256)))
  const w = new Writer().spec({ format: 3, channels: 2, rate: 48000 }).map([1, 2]).u32(NONE).string(null).u32(maxlength).bool(false).u32(fragsize)
  for (let i = 0; i < 9; i++) w.bool(false)
  w.proplist(props({ 'media.name': 'r' })).u32(NONE).bool(false).bool(false).bool(false).u8(0).cvolume([0x10000, 0x10000]).bool(false).bool(false).bool(false).bool(false).bool(false)
  command(CMD.createRecord, 2, w)
  const hear = (seconds: number): void => {
    const quantum = new Float32Array(480).fill(0.25)
    for (let i = 0; i < seconds * 100; i++) { capture(server.captureRing(), [quantum]); server.changed() }
  }
  return { server, got, hear, tell }
}

describe('a record stream that is not read', () => {
  it('asks to be told what is read, and then holds back at most a window and the stream limit', () => {
    const { server, got, hear, tell } = recording(96000, 4800)
    expect(got.reports).toBeGreaterThan(0)
    tell({ type: 'drained', connection: 1, bytes: got.bytes })
    const before = got.bytes
    hear(20)                                   // 3.8 MB of samples
    expect(got.bytes - before).toBeLessThanOrEqual(LIMIT.window + 2 * got.last)
    const connection = [...server.connections.values()][0]!
    expect((connection as unknown as { backlog: { kept: number } }).backlog.kept).toBeLessThanOrEqual(96000 + got.last)
    const sent = got.bytes
    tell({ type: 'drained', connection: 1, bytes: 1 << 30 })
    expect(got.bytes).toBeGreaterThan(sent)
  })

  it('is never held back where the kernel says nothing', () => {
    const { got, hear } = recording(96000, 4800)
    hear(2)
    expect(got.bytes).toBeGreaterThan(300000)
  })

  it('ends with its program', () => {
    const { server, hear } = recording(96000, 4800)
    hear(0.1)
    server.ended(7)
    expect(server.connections.size).toBe(0)
    expect(server.recording).toBe(false)
  })
})
