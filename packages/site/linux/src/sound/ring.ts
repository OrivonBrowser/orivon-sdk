// The ring the sound server and the AudioWorklet share: float frames, one writer, one reader, no lock and no copy.
// Indices count frames and wrap at 2^32. The reader rings the doorbell when it passes `wakeAt` or runs dry.

export const H = { write: 0, read: 1, flags: 2, gainL: 3, gainR: 4, wakeAt: 5, armed: 6, dry: 7, rate: 8, channels: 9 } as const
export const FLAG = { playing: 1, starved: 2 } as const
const HEADER = 16

export interface Ring {
  buffer: SharedArrayBuffer
  head: Int32Array
  gains: Float32Array
  data: Float32Array
  frames: number       // capacity, a power of two
  channels: number     // 1 or 2
}

export function createRing (frames: number, channels: number, rate: number): Ring {
  let size = 256
  while (size < frames) size *= 2
  const buffer = new SharedArrayBuffer((HEADER + size * channels) * 4)
  const ring = openRing(buffer, channels)
  ring.head[H.rate] = rate
  ring.head[H.channels] = channels
  ring.gains[H.gainL] = 1
  ring.gains[H.gainR] = 1
  return ring
}

export function openRing (buffer: SharedArrayBuffer, channels?: number): Ring {
  const head = new Int32Array(buffer, 0, HEADER)
  const ch = channels ?? head[H.channels]!
  const data = new Float32Array(buffer, HEADER * 4)
  return { buffer, head, gains: new Float32Array(buffer, 0, HEADER), data, frames: data.length / ch, channels: ch }
}

export const queued = (r: Ring): number => (Atomics.load(r.head, H.write) - Atomics.load(r.head, H.read)) >>> 0
/** Two frames are kept: the one behind the reader is its interpolation history. */
export const space = (r: Ring): number => Math.max(0, r.frames - queued(r) - 2)

/** Advances the reader by `n` frames, then tells whether the server has something to do. */
export function consumed (r: Ring, n: number): boolean {
  const read = (Atomics.load(r.head, H.read) + n) | 0
  Atomics.store(r.head, H.read, read)
  let ring = false
  if (Atomics.load(r.head, H.armed) === 1 && ((read - Atomics.load(r.head, H.wakeAt)) | 0) >= 0) {
    ring = Atomics.compareExchange(r.head, H.armed, 1, 0) === 1
  }
  return ring
}

/** The reader found nothing while playing: said once, until the writer clears the flag. */
export function starve (r: Ring): boolean {
  if ((Atomics.or(r.head, H.flags, FLAG.starved) & FLAG.starved) !== 0) return false
  Atomics.add(r.head, H.dry, 1)
  return true
}

export function ringBell (bell: Int32Array): void {
  Atomics.add(bell, 0, 1)
  Atomics.notify(bell, 0)
}
