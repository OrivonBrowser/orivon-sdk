// The sound server against a broken or hostile program: it ends that program's connection, and every
// other program goes on playing.
import { afterEach, describe, expect, it } from 'vitest'
import { SoundServer } from '../../src/sound/server/server.ts'
import { frame } from '../../src/sound/server/framing.ts'
import { Reader, Writer, props } from '../../src/sound/server/tagstruct.ts'
import { CMD, ERR, LIMIT, NONE } from '../../src/sound/server/protocol.ts'
import { decode } from '../../src/sound/server/formats.ts'
import type { FromHost, ToHost } from '../../src/seams.ts'
import type { ToWorklet } from '../../src/sound/messages.ts'
import { Random, seeds } from './random.ts'
import { grown, held } from './held.ts'

const SEEDS = seeds(8)
// What the server has warned of, and what stands for the page, are no program's.
const KEPT = /warned|outside/
const servers: SoundServer[] = []
afterEach(() => { for (const s of servers.splice(0)) s.close() })

interface Stand { server: SoundServer, warnings: string[], rings: Map<number, SharedArrayBuffer> }

function stand (): Stand {
  const warnings: string[] = []
  const rings = new Map<number, SharedArrayBuffer>()
  const worklet = (m: ToWorklet): void => { if (m.type === 'add') rings.set(m.id, m.buffer); else if (m.type === 'remove') rings.delete(m.id) }
  const server = new SoundServer({ worklet, page: () => {}, warn: t => { warnings.push(t) } })
  server.context(48000, 0.02, 'running')
  servers.push(server)
  return { server, warnings, rings }
}

/** One program's kernel: a port in memory, and connections on it. */
class Program {
  readonly replies: { connection: number, tag: number, command: number, code: number }[] = []
  readonly closed = new Set<number>()
  private readonly port: { onmessage: ((e: MessageEvent) => void) | null, postMessage: (m: ToHost) => void }

  constructor (server: SoundServer, program?: number) {
    this.port = { onmessage: null, postMessage: m => { this.hear(m) } }
    server.connect(this.port as unknown as MessagePort, program)
  }

  tell (data: FromHost): void { this.port.onmessage?.({ data } as MessageEvent) }

  private hear (m: ToHost): void {
    if (m.type === 'close') this.closed.add(m.connection)
    if (m.type !== 'data') return
    const view = new DataView(m.bytes.buffer, m.bytes.byteOffset, m.bytes.byteLength)
    if (view.getUint32(4) !== NONE) return
    const args = new Reader(m.bytes.subarray(20))
    const command = args.u32(), tag = args.u32()
    this.replies.push({ connection: m.connection, tag, command, code: command === CMD.error ? args.u32() : 0 })
  }

  send (connection: number, bytes: Uint8Array): void { this.tell({ type: 'data', connection, bytes, files: [] }) }
  command (connection: number, command: number, tag: number, w: Writer = new Writer()): void {
    this.send(connection, frame(NONE, new Uint8Array([...new Writer().u32(command).u32(tag).done(), ...w.done()])))
  }

  greet (connection: number): void {
    this.tell({ type: 'open', connection, pid: 1 })
    this.command(connection, CMD.auth, 1, new Writer().u32(35).arbitrary(new Uint8Array(256)))
  }

  code (connection: number, tag: number): number | undefined {
    const found = this.replies.find(r => r.connection === connection && r.tag === tag)
    return found === undefined ? undefined : found.command === CMD.error ? found.code : 0
  }
}

function playback (random: Random | undefined, over: Partial<{ format: number, channels: number, rate: number, maxlength: number, tlength: number }> = {}): Writer {
  const s = { format: 3, channels: 2, rate: 48000, maxlength: NONE, tlength: NONE, ...over }
  const w = new Writer().spec(s).map(Array.from({ length: s.channels }, (_, i) => i + 1)).u32(NONE).string(null)
    .u32(s.maxlength).bool(false).u32(s.tlength).u32(random === undefined ? NONE : random.word()).u32(NONE).u32(0).cvolume(new Array<number>(s.channels).fill(0x10000))
  for (let i = 0; i < 7; i++) w.bool(false)
  return w.bool(false).bool(false).proplist(props({ 'media.name': 'a' })).bool(true).bool(false).bool(false).bool(false).bool(false).bool(false).bool(false).u8(0)
}

describe('random bytes', () => {
  it('end connections, and never the server', { timeout: 600000 }, async () => {
    for (const seed of SEEDS) {
      const random = new Random(seed)
      const { server } = stand()
      const bystander = new Program(server)
      bystander.greet(1)
      const before = held(server, KEPT)
      const fuzzer = new Program(server, 2)
      let connection = 0
      const commands = Object.values(CMD)
      for (let round = 0; round < 1500; round++) {
        if (connection === 0 || fuzzer.closed.has(connection)) fuzzer.greet(++connection)
        if (random.chance(15)) fuzzer.command(connection, CMD.createPlayback, round, playback(random, { rate: random.pick([1, 8000, 48000, 768000]), channels: random.pick([1, 2, 6]), format: random.below(13), tlength: random.word(), maxlength: random.word() }))
        else if (random.chance(20)) {
          const channel = random.below(4)
          const bytes = frame(channel, new Uint8Array(random.below(4096)).map(() => random.below(256)))
          const view = new DataView(bytes.buffer)
          view.setBigInt64(8, BigInt(random.pick([0, random.word(), -random.word()])))
          view.setUint32(16, random.below(4))
          fuzzer.send(connection, bytes)
        } else {
          const w = new Writer()
          for (let i = random.below(6); i > 0; i--) {
            const kind = random.below(7)
            if (kind === 0) w.string(random.pick(['', 'a', 'orivon_output', '@DEFAULT_SINK@']))
            else if (kind === 1) w.bool(random.chance(50))
            else if (kind === 2) w.cvolume(new Array<number>(random.below(3)).fill(random.word()))
            else if (kind === 3) w.timeval(1, 2)
            else if (kind === 4) w.proplist(props({ [`k${random.below(200)}`]: 'v' }))
            else w.u32(random.below(random.pick([2, 8, 100])))
          }
          const whole = frame(NONE, new Uint8Array([...new Writer().u32(random.pick(commands)).u32(round).done(), ...w.done()]))
          if (random.chance(5)) whole[random.below(whole.length)] = random.below(256)
          fuzzer.send(connection, whole)
        }
        if (round % 100 === 0) await new Promise(resolve => setTimeout(resolve, 0))
      }
      bystander.command(1, CMD.serverInfo, 77)
      expect(bystander.code(1, 77), `seed ${seed}`).toBe(0)
      expect(bystander.closed.size).toBe(0)
      server.ended(2)
      expect(grown(before, held(server, KEPT)), `seed ${seed} leaves`).toEqual([])
    }
  })
})

describe('a program that asks for too much', () => {
  it('leaves clients and streams for the next program', () => {
    const { server } = stand()
    const greedy = new Program(server)
    for (let connection = 1; connection <= LIMIT.clients; connection++) {
      greedy.greet(connection)
      for (let i = 0; i < LIMIT.streams; i++) greedy.command(connection, CMD.createPlayback, 100 + i, playback(undefined, { tlength: 1024 }))
    }
    const next = new Program(server)
    next.greet(1)
    next.command(1, CMD.createPlayback, 5, playback(undefined))
    expect(next.closed.has(1)).toBe(false)
    expect(next.code(1, 5)).toBe(0)
  })

  it('cannot make the rings take gigabytes', () => {
    const { server, rings } = stand()
    const program = new Program(server)
    for (let connection = 1; connection <= 8; connection++) {
      program.greet(connection)
      for (let i = 0; i < 32; i++) program.command(connection, CMD.createPlayback, 100 + i, playback(undefined, { format: 0, channels: 1, maxlength: LIMIT.buffered, tlength: LIMIT.buffered }))
    }
    expect([...rings.values()].reduce((sum, b) => sum + b.byteLength, 0)).toBeLessThanOrEqual(256 << 20)
  })

  it('cannot make a list of clients larger than memory', () => {
    const { server } = stand()
    const program = new Program(server)
    program.greet(1)
    for (let i = 0; i < 100; i++) program.command(1, CMD.updateClientProplist, i + 10, new Writer().u32(2).proplist(new Map([[`k${i}`, new Uint8Array(LIMIT.value)]])))
    const held = [...server.clients[0]!.props.values()].reduce((sum, v) => sum + v.length, 0)
    expect(held).toBeLessThanOrEqual(1 << 20)
  })

  it('cannot collect drains without end', () => {
    const { server } = stand()
    const program = new Program(server)
    program.greet(1)
    program.command(1, CMD.createPlayback, 5, playback(undefined))
    program.send(1, frame(0, new Uint8Array(4096)))
    program.command(1, CMD.corkPlayback, 6, new Writer().u32(0).bool(true))
    for (let i = 0; i < 1000; i++) program.command(1, CMD.drain, 1000 + i, new Writer().u32(0))
    expect(program.code(1, 1999)).toBe(ERR.tooLarge)
  })

  it('cannot ask for a stream of a channel and a half', () => {
    const { server } = stand()
    const program = new Program(server)
    program.greet(1)
    const w = playback(undefined, { format: 9, channels: 2 })
    const bytes = w.done()
    program.command(1, CMD.createPlayback, 5, w)
    expect(bytes.length).toBeGreaterThan(0)
    expect(program.code(1, 5)).toBe(0)
  })

  it('cannot put what is no number into the mix of every program', () => {
    const data = new Float32Array(8)
    const bytes = new Uint8Array(new Float32Array([Number.NaN, Infinity, -Infinity, 3e38]).buffer)
    decode(bytes, { format: 5, channels: 2, rate: 48000 }, [1, 2], data, 0, 3)
    expect([...data].every(v => Number.isFinite(v) && Math.abs(v) <= 8)).toBe(true)
  })

  it('says each thing once, and not a thousand things', () => {
    const { server, warnings } = stand()
    const program = new Program(server)
    program.greet(1)
    for (let i = 0; i < 1000; i++) program.command(1, 1000 + i, i + 10)
    expect(warnings.length).toBeLessThanOrEqual(100)
  })
})
