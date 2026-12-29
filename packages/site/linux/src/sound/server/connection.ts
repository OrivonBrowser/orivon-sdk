// One client: its frames, its commands, its streams.
import { Frames, frame } from './framing.ts'
import { Backlog } from './backlog.ts'
import { Reader, Writer } from './tagstruct.ts'
import { CMD, ERR, EVENT, NONE, VERSION, ProtocolError, Refused } from './protocol.ts'
import { STREAMS } from './streams.ts'
import { QUERIES } from './queries.ts'
import { CONTROLS } from './controls.ts'
import type { SoundServer, ClientState, PlaybackState, RecordState } from './server.ts'

/** A command: reads its arguments, and either answers in `reply`, answers later (returns false), or throws `Refused`. */
export type Handler = (connection: Connection, args: Reader, reply: Writer, tag: number, command: number) => boolean | void

const HANDLERS: Record<number, Handler> = { ...STREAMS, ...QUERIES, ...CONTROLS }

export class Connection {
  readonly playbacks = new Map<number, PlaybackState>()
  readonly records = new Map<number, RecordState>()
  client: ClientState
  version = 0
  mask = 0
  private readonly frames: Frames
  private dead = false
  private nextPlayback = 0
  private nextRecord = 0
  private current: PlaybackState | undefined
  private seek = 0
  private offset = 0
  readonly server: SoundServer
  private readonly send: (bytes: Uint8Array, report: boolean) => void
  readonly end: () => void
  /** The port the connection came in on: one program and its children. */
  readonly program: number
  private readonly backlog: Backlog
  /** From the first record stream on the kernel is asked to say what the program reads. */
  private watched = false

  constructor (server: SoundServer, program: number, send: (bytes: Uint8Array, report: boolean) => void, end: () => void) {
    this.server = server
    this.program = program
    this.send = send
    this.backlog = new Backlog(bytes => { this.out(bytes) })
    this.end = () => { this.drop(); end() }
    this.client = { index: server.indices().client(), props: new Map() }
    this.frames = new Frames({
      packet: bytes => { this.packet(bytes) },
      samples: (channel, seek, offset, bytes, first) => {
        if (first) {
          this.current = this.playbacks.get(channel)
          this.seek = seek
          this.offset = offset
          this.current?.stream.seek(this.seek, this.offset)
        }
        this.current?.stream.write(bytes)
      },
    })
  }

  receive (bytes: Uint8Array): void {
    if (this.dead) return
    try {
      this.frames.push(bytes)
    } catch (error) {
      this.server.warn(`Sound: a program sent a message that is not the protocol (${error instanceof Error ? error.message : String(error)}); its connection is closed`)
      this.end()
    }
  }

  private packet (bytes: Uint8Array): void {
    const args = new Reader(bytes)
    const command = args.u32()
    const tag = args.u32()
    if (command !== CMD.auth && this.version === 0) throw new ProtocolError('a command before the greeting')
    const reply = new Writer().u32(CMD.reply).u32(tag)
    try {
      const handler = HANDLERS[command]
      if (handler === undefined) {
        const name = Object.entries(CMD).find(([, n]) => n === command)?.[0] ?? String(command)
        this.server.warn(`Sound: the PulseAudio command ${name} is not supported`)
        throw new Refused(ERR.command)
      }
      if (handler(this, args, reply, tag, command) !== false) this.packetOut(reply)
    } catch (error) {
      if (!(error instanceof Refused)) throw error
      this.packetOut(new Writer().u32(CMD.error).u32(tag).u32(error.code))
    }
  }

  private out (bytes: Uint8Array): void {
    if (this.dead) return
    if (this.watched) this.backlog.sent(bytes.length)
    this.send(bytes, this.watched)
  }

  packetOut (w: Writer): void { this.out(frame(NONE, w.done())) }
  samplesOut (channel: number, bytes: Uint8Array): void {
    const stream = this.records.get(channel)?.stream
    if (!this.dead && stream !== undefined) this.backlog.push(channel, frame(channel, bytes), stream.maxlength, 2 * stream.fragsize)
  }

  /** The kernel: the program has read this many bytes of what was sent. */
  wasRead (bytes: number): void { this.backlog.read(bytes) }
  watch (): void { this.watched = true }
  unkeep (channel: number): void { this.backlog.drop(channel) }
  /** A message of the server's own. */
  notice (command: number): Writer { return new Writer().u32(command).u32(NONE) }
  simple (tag: number): void { this.packetOut(new Writer().u32(CMD.reply).u32(tag)) }

  event (type: number, index: number): void {
    if ((this.mask & (1 << (type & 0x0f))) === 0) return
    this.packetOut(this.notice(CMD.subscribeEvent).u32(type).u32(index))
  }

  channel (kind: 'playback' | 'record'): number { return kind === 'playback' ? this.nextPlayback++ : this.nextRecord++ }

  playback (channel: number): PlaybackState {
    const s = this.playbacks.get(channel)
    if (s === undefined) throw new Refused(ERR.noEntity)
    return s
  }

  record (channel: number): RecordState {
    const s = this.records.get(channel)
    if (s === undefined) throw new Refused(ERR.noEntity)
    return s
  }

  removePlayback (channel: number): void {
    const s = this.playbacks.get(channel)
    if (s === undefined) return
    this.playbacks.delete(channel)
    this.server.removed(s)
  }

  removeRecord (channel: number): void {
    const s = this.records.get(channel)
    if (s === undefined) return
    this.records.delete(channel)
    this.backlog.drop(channel)
    this.server.subscribed(EVENT.sourceOutput, EVENT.remove, s.index)
  }

  killRecords (): void {
    for (const channel of [...this.records.keys()]) {
      this.packetOut(this.notice(CMD.recordKilled).u32(channel))
      this.removeRecord(channel)
    }
  }

  drop (): void {
    if (this.dead) return
    this.dead = true
    for (const c of [...this.playbacks.keys()]) this.removePlayback(c)
    for (const c of [...this.records.keys()]) this.removeRecord(c)
    if (this.version > 0) this.server.subscribed(EVENT.client, EVENT.remove, this.client.index)
  }

  authorise (version: number): number {
    if (version < 13) throw new Refused(ERR.version)
    this.version = Math.min(version, VERSION)
    return VERSION
  }
}
