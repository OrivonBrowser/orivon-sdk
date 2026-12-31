// The sound server: the clients and streams of every program of a page, the doorbell the AudioWorklet rings, and the clock
// that stands in for it until the first press. Nothing runs while nothing plays or records.
import { H, FLAG, createRing, consumed, starve, queued, type Ring } from '../ring.ts'
import { capture as writeCapture } from '../mix.ts'
import { Connection } from './connection.ts'
import { LIMIT, VOLUME_NORM, EVENT } from './protocol.ts'
import type { Playback } from './playback.ts'
import type { Recording } from './record.ts'
import type { Proplist } from './tagstruct.ts'
import type { ContextState, ServerToPage, ToWorklet } from '../messages.ts'
import type { ToHost } from '../../seams.ts'
import type { FromKernel } from '../messages.ts'

export interface ClientState { index: number, props: Proplist }
export interface PlaybackState { index: number, channel: number, name: string, props: Proplist, client: ClientState, stream: Playback, voice: number }
export interface RecordState { index: number, channel: number, name: string, props: Proplist, client: ClientState, stream: Recording }

export interface Outside {
  page (message: ServerToPage): void
  worklet (message: ToWorklet): void
  warn (text: string): void
}

const TICK = 10   // ms, only while the context is blocked and something runs
const ASK_AGAIN = 5000   // ms after a refusal

export class SoundServer {
  rate = 48000
  latency = 0.02
  micLatency = 0.02
  state: ContextState = 'blocked'
  readonly cookie = Math.floor(Math.random() * 0xffffffff)
  sinkVolume = [VOLUME_NORM, VOLUME_NORM]
  sinkMuted = false
  sourceVolume = [VOLUME_NORM, VOLUME_NORM]
  sourceMuted = false
  private deniedAt = -Infinity
  /** Said no a moment ago: a question the person only closed, or a microphone plugged in since, is tried again. */
  get micDenied (): boolean { return performance.now() - this.deniedAt < ASK_AGAIN }
  readonly connections = new Map<string, Connection>()
  private readonly bell = new Int32Array(new SharedArrayBuffer(4))
  capture: Ring | undefined
  private next = { client: 0, playback: 0, record: 0, voice: 0, port: 0 }
  private readonly ports = new Map<number, number>()
  private clock: ReturnType<typeof setInterval> | undefined
  private clockAt = 0
  private wasBusy = false
  private wasRecording = false
  private readonly warned = new Set<string>()
  private closed = false
  readonly outside: Outside

  constructor (outside: Outside) {
    this.outside = outside
    outside.worklet({ type: 'bell', buffer: this.bell.buffer as SharedArrayBuffer })
    this.listen()
  }

  /** One port serves one kernel, with all the connections of its program's family. `program` names it to `ended`. */
  connect (port: MessagePort, program?: number, early: readonly FromKernel[] = []): void {
    const id = this.next.port++
    if (program !== undefined) this.ports.set(program, id)
    port.onmessage = (event: MessageEvent<FromKernel>) => { this.fromHost(id, port, event.data) }
    for (const message of early) this.fromHost(id, port, message)
  }

  /** The program is gone, however it went: its connections and streams end with it. */
  ended (program: number): void {
    const id = this.ports.get(program)
    if (id === undefined) return
    this.ports.delete(program)
    for (const [key, c] of this.connections) if (c.program === id) { c.drop(); this.connections.delete(key) }
    this.changed()
  }

  private fromHost (id: number, port: MessagePort, message: FromKernel): void {
    const key = `${id}:${'connection' in message ? message.connection : -1}`
    if (message.type === 'open') {
      if (this.connections.size >= LIMIT.clients || [...this.connections.values()].filter(c => c.program === id).length >= LIMIT.programClients) {
        this.warn('Sound: a program opened more connections than one program may have; the new one is refused')
        port.postMessage({ type: 'close', connection: message.connection } satisfies ToHost)
        return
      }
      const send = (bytes: Uint8Array, report: boolean): void => {
        const data: ToHost & { type: 'data' } = { type: 'data', connection: message.connection, bytes, files: [] }
        if (report) data.report = true
        port.postMessage(data, [bytes.buffer as ArrayBuffer])
      }
      const end = (): void => {
        this.connections.delete(key)
        port.postMessage({ type: 'close', connection: message.connection } satisfies ToHost)
      }
      this.connections.set(key, new Connection(this, id, send, end))
    } else if (message.type === 'data') {
      for (const file of message.files) port.postMessage({ type: 'release', file: file.file } satisfies ToHost)
      const connection = this.connections.get(key)
      if (connection === undefined) return
      const taken = message.bytes.length
      connection.receive(message.bytes)
      port.postMessage({ type: 'taken', connection: message.connection, bytes: taken } satisfies ToHost)
      this.changed()
    } else if (message.type === 'drained') {
      this.connections.get(key)?.wasRead(message.bytes)
    } else if (message.type === 'close') {
      this.connections.get(key)?.drop()
      this.connections.delete(key)
      this.changed()
    }
  }

  context (rate: number, latency: number, state: ContextState): void {
    this.rate = rate
    this.latency = latency
    this.state = state
    this.changed()
  }

  microphone (granted: boolean, latency: number, missing = false): void {
    this.deniedAt = granted ? -Infinity : performance.now()
    this.micLatency = latency
    if (granted) return
    this.warn(`Recording: ${missing ? 'this computer has no microphone' : 'the microphone was refused'}; record streams are ended`)
    for (const c of this.connections.values()) c.killRecords()
    this.changed()
  }

  warn (text: string): void {
    if (this.warned.has(text) || this.warned.size >= 32) return
    this.warned.add(text)
    this.outside.warn(text)
  }

  indices (): { client: () => number, playback: () => number, record: () => number, voice: () => number } {
    const n = this.next
    return { client: () => n.client++, playback: () => n.playback++, record: () => n.record++, voice: () => n.voice++ }
  }

  get playbacks (): PlaybackState[] { return [...this.connections.values()].flatMap(c => [...c.playbacks.values()]) }
  get records (): RecordState[] { return [...this.connections.values()].flatMap(c => [...c.records.values()]) }
  get clients (): ClientState[] { return [...this.connections.values()].map(c => c.client) }
  get playing (): boolean { return this.playbacks.some(p => p.stream.busy) }
  get recording (): boolean { return this.records.some(r => !r.stream.corked) }

  /** The ring the microphone fills, made when the first program records. */
  captureRing (): Ring {
    if (this.capture === undefined) {
      this.capture = createRing(this.rate, 2, this.rate)
      this.outside.worklet({ type: 'mic', buffer: this.capture.buffer })
    }
    return this.capture
  }

  gains (): void { for (const p of this.playbacks) p.stream.setGains(this.sinkVolume, this.sinkMuted) }

  subscribed (facility: number, change: number, index: number): void {
    for (const c of this.connections.values()) c.event(facility | change, index)
  }

  /** Brings every stream up to date, then says whether anything runs. */
  changed (): void {
    if (this.closed) return
    const latency = this.state === 'blocked' ? 0 : this.latency
    const playbacks = this.playbacks
    const running = playbacks.filter(p => !p.stream.corked).length
    for (const p of playbacks) p.stream.update(latency, running)
    const records = this.records
    const ring = this.capture
    if (ring !== undefined && records.length > 0) {
      let wake: number | undefined
      for (const r of records) {
        r.stream.pull(ring, this.rate, this.sourceVolume, this.sourceMuted)
        if (r.stream.corked) continue
        const at = r.stream.wakeAt(this.rate)
        if (wake === undefined || ((at - wake) | 0) < 0) wake = at
      }
      if (wake !== undefined) {
        Atomics.store(ring.head, H.wakeAt, wake)
        Atomics.store(ring.head, H.armed, 1)
      }
    }
    this.announce()
  }

  private announce (): void {
    const recording = this.recording
    if (recording !== this.wasRecording) {
      this.wasRecording = recording
      this.outside.page({ type: 'record', on: recording })
    }
    const busy = this.playing || recording
    if (busy !== this.wasBusy) {
      this.wasBusy = busy
      this.outside.page({ type: 'busy', busy })
    }
    const own = busy && this.state === 'blocked'
    if (own && this.clock === undefined) {
      this.clockAt = performance.now()
      this.clock = setInterval(() => { this.tick() }, TICK)
    } else if (!own && this.clock !== undefined) {
      clearInterval(this.clock)
      this.clock = undefined
    }
  }

  /** What the worklet would have done, at the same pace, with no sound. */
  private tick (): void {
    const seconds = Math.min(1, (performance.now() - this.clockAt) / 1000)
    this.clockAt += seconds * 1000
    for (const { stream } of this.playbacks) {
      const { ring } = stream
      if ((Atomics.load(ring.head, H.flags) & FLAG.playing) === 0) continue
      const want = Math.round(seconds * stream.spec.rate)
      const n = Math.min(want, queued(ring))
      consumed(ring, n)
      if (n < want) starve(ring)
    }
    if (this.capture !== undefined && this.recording) {
      const silence = new Float32Array(Math.round(seconds * this.rate))
      writeCapture(this.capture, [silence])
    }
    this.changed()
  }

  private listen (): void {
    if (this.closed) return
    const seen = Atomics.load(this.bell, 0)
    this.changed()
    const wait = Atomics.waitAsync(this.bell, 0, seen)
    if (wait.async) void wait.value.then(() => { this.listen() })
    else setTimeout(() => { this.listen() }, 0)
  }

  close (): void {
    for (const c of this.connections.values()) c.end()
    this.closed = true
    if (this.clock !== undefined) clearInterval(this.clock)
    Atomics.add(this.bell, 0, 1)
    Atomics.notify(this.bell, 0)
  }

  removed (p: PlaybackState): void {
    this.outside.worklet({ type: 'remove', id: p.voice })
    this.subscribed(EVENT.sinkInput, EVENT.remove, p.index)
  }
}
