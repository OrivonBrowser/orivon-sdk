// One record stream: what the microphone put in the capture ring, resampled to the stream's rate and encoded in fragments.
import { H, type Ring } from '../ring.ts'
import { encode, frameSize, sideGains, gain } from './formats.ts'
import { VOLUME_NORM, LIMIT } from './protocol.ts'
import type { SampleSpec } from './tagstruct.ts'

const UNSET = 0xffffffff

export class Recording {
  readonly size: number
  readonly maxlength: number
  fragsize: number
  corked: boolean
  produced = 0
  volumes: number[]
  muted = false
  private at: number
  private pos = 0
  private last: [number, number] = [0, 0]
  private readonly out: Float32Array
  private filled = 0
  readonly spec: SampleSpec
  readonly map: number[]
  private readonly send: (bytes: Uint8Array) => void

  constructor (spec: SampleSpec, map: number[], maxlength: number, fragsize: number, corked: boolean, volumes: number[], capture: Ring, lag: number, send: (bytes: Uint8Array) => void) {
    this.spec = spec
    this.map = map
    this.send = send
    this.size = frameSize(spec)
    this.maxlength = maxlength === UNSET || maxlength > LIMIT.buffered ? LIMIT.buffered : maxlength
    const most = Math.min(this.maxlength, this.size * spec.rate)    // a second at most in one fragment
    const asked = fragsize === UNSET ? this.size * Math.ceil(spec.rate * 0.025) : fragsize
    this.fragsize = Math.max(this.size * Math.ceil(spec.rate * 0.005), Math.min(asked, most))
    this.fragsize -= this.fragsize % this.size
    this.corked = corked
    this.volumes = volumes
    this.out = new Float32Array(this.fragsize / this.size * 2)
    // A source delivers nothing before its latency has passed; `lag` is that, in frames of the ring.
    this.at = (Atomics.load(capture.head, H.write) + lag) >>> 0
  }

  /** Where in the capture ring this stream next has a whole fragment. */
  wakeAt (contextRate: number): number {
    const frames = (this.out.length - this.filled) / 2
    return (this.at + Math.max(1, Math.ceil(frames * contextRate / this.spec.rate))) | 0
  }

  pull (capture: Ring, contextRate: number, source: readonly number[], sourceMuted: boolean): void {
    const write = Atomics.load(capture.head, H.write) >>> 0
    if (this.corked) { this.at = write; return }
    if (((write - this.at) | 0) < 0) return
    let have = (write - this.at) >>> 0
    if (have > capture.frames - 512) { this.at = (write - (capture.frames >> 1)) >>> 0; have = capture.frames >> 1 }
    const [l, r] = sideGains(this.volumes, this.map)
    const silent = this.muted || sourceMuted
    const gl = silent ? 0 : Math.min(LIMIT.gain, l * gain(source[0] ?? VOLUME_NORM))
    const gr = silent ? 0 : Math.min(LIMIT.gain, r * gain(source[1] ?? VOLUME_NORM))
    const ratio = contextRate / this.spec.rate
    const mask = capture.frames - 1
    let pos = this.pos
    while (Math.floor(pos) < have) {
      const i = Math.floor(pos), t = pos - i
      const a = ((this.at + i) & mask) * 2
      const b = i + 1 < have ? ((this.at + i + 1) & mask) * 2 : a
      this.out[this.filled] = gl * (capture.data[a]! + t * (capture.data[b]! - capture.data[a]!))
      this.out[this.filled + 1] = gr * (capture.data[a + 1]! + t * (capture.data[b + 1]! - capture.data[a + 1]!))
      this.filled += 2
      pos += ratio
      if (this.filled === this.out.length) {
        const bytes = encode(this.out, this.spec, this.map)
        this.filled = 0
        this.produced += bytes.length
        this.send(bytes)
      }
    }
    const whole = Math.min(Math.floor(pos), have)
    this.at = (this.at + whole) >>> 0
    this.pos = pos - whole
  }

  flush (capture: Ring): void {
    this.at = Atomics.load(capture.head, H.write) >>> 0
    this.filled = 0
  }
}
