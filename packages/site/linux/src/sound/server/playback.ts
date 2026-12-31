// One playback stream: its ring, how much to ask the client for, when it starts, drains and runs dry.
import { H, FLAG, createRing, queued, space, type Ring } from '../ring.ts'
import { decode, frameSize, bytesPerSecond, sideGains, gain } from './formats.ts'
import { VOLUME_NORM, LIMIT } from './protocol.ts'
import type { SampleSpec, Proplist } from './tagstruct.ts'

export interface Attr { maxlength: number, tlength: number, prebuf: number, minreq: number }
export interface Asked extends Attr { adjustLatency: boolean, earlyRequests: boolean }

export interface Events {
  request (bytes: number): void
  started (): void
  underflow (readIndex: number): void
  overflow (): void
  /** The drain may be answered: every sample has reached the speaker. */
  drained (tag: number): void
}

const UNSET = 0xffffffff
const MOST_FRAMES = (1 << 19) - 2     // a ring of 4 MB at most: eleven seconds at 48 kHz

export class Playback {
  readonly ring: Ring
  readonly size: number
  attr: Attr
  written = 0
  private read = 0              // frames consumed since the start
  private lastRead = 0
  private lastDry = 0
  private outstanding = 0
  private unanswered = 0        // requests since the client last wrote
  private started = false
  private announced = false
  corked: boolean
  private triggered = false
  private draining: number[] = []
  private playedFrom = 0
  private dryFrom = 0
  private slack = 0             // bytes asked for over `tlength`, grown by each underrun
  private carry = new Uint8Array(0)
  volumes: number[]
  muted = false
  readonly spec: SampleSpec
  readonly map: number[]
  private readonly events: Events

  constructor (spec: SampleSpec, map: number[], asked: Asked, corked: boolean, volumes: number[], muted: boolean, sinkLatency: number, events: Events) {
    this.spec = spec
    this.map = map
    this.events = events
    this.size = frameSize(spec)
    this.attr = fixAttr(spec, asked, sinkLatency)
    this.corked = corked
    this.volumes = volumes
    this.muted = muted
    const frames = Math.min(MOST_FRAMES, this.attr.maxlength / this.size, Math.max(2 * this.attr.tlength / this.size, this.attr.tlength / this.size + spec.rate / 2))
    this.ring = createRing(frames + 2, Math.min(spec.channels, 2), spec.rate)
    this.attr.maxlength = Math.min(this.attr.maxlength, (this.ring.frames - 2) * this.size)
    this.attr.tlength = Math.min(this.attr.tlength, this.attr.maxlength)
    this.attr.prebuf = Math.min(this.attr.prebuf, this.attr.tlength)
  }

  /** What the client is told to send first. */
  firstRequest (): number {
    this.outstanding = this.attr.tlength
    return this.attr.tlength
  }

  get queuedBytes (): number { return queued(this.ring) * this.size }
  get readIndex (): number { this.sync(); return this.read * this.size }
  get playing (): boolean { return this.started && !this.corked }
  get busy (): boolean { return (this.playing && (queued(this.ring) > 0 || this.draining.length > 0)) }
  get playingFor (): number { return this.playing && queued(this.ring) > 0 ? this.readIndex - this.playedFrom : 0 }
  get underrunFor (): number { return this.playing && queued(this.ring) > 0 ? 0 : this.readIndex - this.dryFrom }

  private sync (): void {
    const now = Atomics.load(this.ring.head, H.read) >>> 0
    this.read += (now - this.lastRead) >>> 0
    this.lastRead = now
  }

  /** The server's part of the volume, on top of the stream's own. */
  setGains (sink: readonly number[], sinkMuted: boolean): void {
    const [l, r] = sideGains(this.volumes, this.map)
    const silent = this.muted || sinkMuted
    this.ring.gains[H.gainL] = silent ? 0 : Math.min(LIMIT.gain, l * gain(sink[0] ?? VOLUME_NORM))
    this.ring.gains[H.gainR] = silent ? 0 : Math.min(LIMIT.gain, r * gain(sink[1] ?? VOLUME_NORM))
  }

  /** Samples from the client, in pieces of any size. */
  write (bytes: Uint8Array): void {
    // Below zero where the client writes more than it was asked for (SDL 2 does, it adds up the totals its callback is given):
    // the client's own count goes below zero too and calls nobody until it is asked for that much again, as a daemon asks.
    this.unanswered = 0
    this.outstanding = Math.max(-this.attr.maxlength, this.outstanding - bytes.length)
    if (this.carry.length > 0) {
      const joined = new Uint8Array(this.carry.length + bytes.length)
      joined.set(this.carry)
      joined.set(bytes, this.carry.length)
      bytes = joined
    }
    const n = Math.floor(bytes.length / this.size)
    this.carry = bytes.slice(n * this.size)
    const fit = Math.min(n, space(this.ring))
    const at = Atomics.load(this.ring.head, H.write)
    decode(bytes.subarray(0, fit * this.size), this.spec, this.map, this.ring.data, at >>> 0, this.ring.frames - 1)
    Atomics.store(this.ring.head, H.write, (at + fit) | 0)
    this.written += fit * this.size
    if (fit < n) this.events.overflow()
    if (fit > 0) Atomics.and(this.ring.head, H.flags, ~FLAG.starved)
  }

  /** Moves the write index, as a write with a seek does: back drops what was queued, forward leaves silence. */
  seek (mode: number, offset: number): void {
    if (mode === 0 && offset === 0) return
    this.carry = new Uint8Array(0)
    const target = mode === 1 ? offset : mode === 2 ? this.readIndex + offset : this.written + offset
    let frames = Math.trunc((target - this.written) / this.size)
    let at = Atomics.load(this.ring.head, H.write)
    if (frames < 0) frames = -Math.min(-frames, queued(this.ring))
    else {
      frames = Math.min(frames, space(this.ring))
      const { data, channels, frames: capacity } = this.ring
      for (let i = 0; i < frames; i++) data.fill(0, (((at + i) >>> 0) & (capacity - 1)) * channels, ((((at + i) >>> 0) & (capacity - 1)) + 1) * channels)
    }
    at = (at + frames) | 0
    Atomics.store(this.ring.head, H.write, at)
    this.written += frames * this.size
  }

  flush (): void {
    this.sync()
    Atomics.store(this.ring.head, H.write, Atomics.load(this.ring.head, H.read))
    this.written = this.read * this.size
    this.carry = new Uint8Array(0)
    this.started = this.attr.prebuf === 0
    this.announced = false
  }

  /** A rate that moves while it plays, as video players steer it. */
  setRate (rate: number): void {
    this.spec.rate = rate
    Atomics.store(this.ring.head, H.rate, rate)
  }

  prebuffer (): void { if (this.attr.prebuf > 0) { this.started = false; this.announced = false } }
  trigger (): void { this.triggered = true }
  /** False where too many drains wait already. */
  drain (tag: number): boolean {
    if (this.draining.length >= LIMIT.drains) return false
    this.draining.push(tag)
    return true
  }

  setAttr (asked: Asked, sinkLatency: number): void {
    const next = fixAttr(this.spec, asked, sinkLatency)
    const room = (this.ring.frames - 2) * this.size
    next.maxlength = Math.min(next.maxlength, room)
    next.tlength = Math.min(next.tlength, room)
    next.prebuf = Math.min(next.prebuf, next.tlength)
    this.attr = next
  }

  /** Looks at what the reader has done and says what follows. `latency`: seconds from the ring to the speaker. */
  update (latency: number, streams = 1): void {
    this.sync()
    const { head } = this.ring
    let have = queued(this.ring)
    const dry = Atomics.load(head, H.dry)
    if (dry !== this.lastDry) {
      this.lastDry = dry
      if (have === 0 && this.playing) {
        this.dryFrom = this.read * this.size
        this.announced = false
        if (this.draining.length === 0) {
          this.events.underflow(this.read * this.size)
          // As a daemon does, a stream that ran dry is given more room: 25 ms a time, 100 ms at most.
          this.slack = Math.min(this.slack + Math.ceil(this.spec.rate * 0.025) * this.size, Math.ceil(this.spec.rate * 0.1) * this.size)
        }
        if (this.attr.prebuf > 0) this.started = false
      }
    }
    if (!this.started && !this.corked && have > 0 &&
        (have * this.size >= this.attr.prebuf || this.draining.length > 0 || this.triggered)) this.started = true
    this.triggered = false
    if (this.playing) Atomics.or(head, H.flags, FLAG.playing)
    else Atomics.and(head, H.flags, ~FLAG.playing)
    if (this.playing && have > 0) {
      Atomics.and(head, H.flags, ~FLAG.starved)
      if (!this.announced) { this.announced = true; this.playedFrom = this.read * this.size; this.events.started() }
    }
    let want = this.attr.tlength + this.slack - have * this.size - this.outstanding
    want -= want % this.size
    // Each request and its answer cross from the program to the page at a cost of their own. Where many streams play,
    // each is asked for more at a time: still with most of its buffer to live on. One that waits to
    // start needs the last of what fills it.
    const least = !this.started ? this.attr.minreq : Math.max(this.attr.minreq, Math.min(this.attr.minreq * Math.ceil(streams / 4), (this.attr.tlength >> 2) - (this.attr.tlength >> 2) % this.size))
    // A client that is held up answers none, and libpulse tells it the total of all at each: one that adds the totals up (SDL)
    // then writes many times what was asked for. So each unanswered one is followed by one twice as large, to a quarter of the whole.
    const step = Math.max(least, Math.min(least * 2 ** this.unanswered, (this.attr.tlength + this.slack) >> 2))
    if (want >= step) { this.unanswered++; this.outstanding += want; this.events.request(want) }
    have = queued(this.ring)
    if (this.draining.length > 0 && have === 0) {
      const tags = this.draining
      this.draining = []
      const answer = (): void => { for (const tag of tags) this.events.drained(tag) }
      if (this.playing && this.read > 0) setTimeout(answer, latency * 1000)
      else answer()
    }
    // Wake when there is room for the next request, or else when the ring is empty.
    const keep = Math.max(0, Math.floor((this.attr.tlength + this.slack - this.outstanding - step) / this.size))
    const ahead = have > keep ? have - keep : have
    Atomics.store(head, H.wakeAt, (this.lastRead + Math.max(1, ahead)) | 0)
    Atomics.store(head, H.armed, this.playing && have > 0 ? 1 : 0)
  }
}

/** PulseAudio's defaults and bounds, with the sink's latency fixed: what `adjust latency` asks for counts it in. */
export function fixAttr (spec: SampleSpec, asked: Asked, sinkLatency: number): Attr {
  const size = frameSize(spec), second = bytesPerSecond(spec)
  const bytes = (seconds: number): number => Math.ceil(seconds * spec.rate) * size
  const whole = (n: number): number => n - n % size
  const maxlength = asked.maxlength === UNSET || asked.maxlength > LIMIT.buffered ? LIMIT.buffered : Math.max(size, whole(asked.maxlength))
  let tlength = asked.tlength === UNSET ? bytes(2) : Math.max(size, whole(asked.tlength))
  let minreq = asked.minreq === UNSET ? Math.min(bytes(0.02), whole(tlength / 4)) : whole(asked.minreq)
  minreq = Math.max(minreq, Math.min(bytes(0.005), second))
  // The device's latency is part of what was asked for, but the device takes its samples in bursts of that order: as a
  // daemon does, keep that much and two requests in the stream, though never more than the program asked for.
  if (asked.adjustLatency && !asked.earlyRequests) tlength = Math.max(tlength - bytes(sinkLatency), Math.min(tlength, bytes(sinkLatency) + 2 * minreq))
  // A request and the samples that answer it cross several threads: less than this underruns.
  tlength = Math.max(tlength, 2 * minreq, minreq + bytes(0.03))
  tlength = Math.min(tlength, Math.max(size, whole(maxlength)))
  minreq = Math.min(minreq, tlength)
  const most = tlength + size - minreq
  const prebuf = asked.prebuf === UNSET || asked.prebuf > most ? most : whole(asked.prebuf)
  return { maxlength, tlength, prebuf, minreq }
}
