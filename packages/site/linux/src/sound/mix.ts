// What the AudioWorklet does each quantum: every playing ring is resampled (cubic), scaled and added to the output, and the
// microphone is put in the capture ring. Kept apart from the processor so that it runs in tests.
import { H, FLAG, consumed, starve, queued, type Ring } from './ring.ts'

export interface Voice { ring: Ring, frac: number }

/** Returns true when the server has to be woken. `outRate` is the context's sample rate. */
export function mixVoice (voice: Voice, left: Float32Array, right: Float32Array, outRate: number): boolean {
  const ring = voice.ring
  const { head, gains, data, frames, channels } = ring
  if ((Atomics.load(head, H.flags) & FLAG.playing) === 0) return false
  const have = queued(ring)
  if (have === 0) return starve(ring)
  const ratio = Atomics.load(head, H.rate) / outRate
  const gl = gains[H.gainL]!
  const gr = gains[H.gainR]!
  const mask = frames - 1
  const start = Atomics.load(head, H.read) >>> 0
  const right1 = channels - 1
  let pos = voice.frac
  let out = 0
  for (; out < left.length; out++) {
    const i = Math.floor(pos)
    if (i >= have) break
    const t = pos - i
    const a = ((start + i - 1) & mask) * channels   // the writer keeps the slot behind the reader
    const b = ((start + i) & mask) * channels
    const c = ((start + Math.min(i + 1, have - 1)) & mask) * channels
    const d = ((start + Math.min(i + 2, have - 1)) & mask) * channels
    if (gl !== 0) left[out]! += gl * cubic(data[a]!, data[b]!, data[c]!, data[d]!, t)
    if (gr !== 0) right[out]! += gr * cubic(data[a + right1]!, data[b + right1]!, data[c + right1]!, data[d + right1]!, t)
    pos += ratio
  }
  const whole = Math.min(Math.floor(pos), have)
  voice.frac = pos - Math.floor(pos)
  let wake = consumed(ring, whole)
  if (out < left.length) wake = starve(ring) || wake
  return wake
}

function cubic (p0: number, p1: number, p2: number, p3: number, t: number): number {
  if (t === 0) return p1
  return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)))
}

/** Writes one quantum of the microphone, stereo, dropping what finds no room. */
export function capture (ring: Ring, input: readonly Float32Array[]): boolean {
  const { head, data, frames } = ring
  const l = input[0]
  if (l === undefined) return false
  const r = input[1] ?? l
  const write = Atomics.load(head, H.write) >>> 0
  const mask = frames - 1
  for (let i = 0; i < l.length; i++) {
    const at = ((write + i) & mask) * 2
    data[at] = l[i]!
    data[at + 1] = r[i]!
  }
  const now = (write + l.length) | 0
  Atomics.store(head, H.write, now)
  return Atomics.load(head, H.armed) === 1 && ((now - Atomics.load(head, H.wakeAt)) | 0) >= 0 &&
    Atomics.compareExchange(head, H.armed, 1, 0) === 1
}
