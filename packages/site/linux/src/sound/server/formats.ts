// PCM in every sample format PulseAudio names, to and from the float frames of a ring, with channels mapped to stereo.
import type { SampleSpec } from './tagstruct.ts'
import { VOLUME_NORM, LIMIT } from './protocol.ts'

// U8, ALAW, ULAW, S16LE, S16BE, F32LE, F32BE, S32LE, S32BE, S24LE, S24BE, S24_32LE, S24_32BE
export const WIDTH = [1, 1, 1, 2, 2, 4, 4, 4, 4, 3, 3, 4, 4]
export const NAMES = ['u8', 'aLaw', 'uLaw', 's16le', 's16be', 'float32le', 'float32be', 's32le', 's32be', 's24le', 's24be', 's24-32le', 's24-32be']

export const frameSize = (s: SampleSpec): number => WIDTH[s.format]! * s.channels
export const bytesPerSecond = (s: SampleSpec): number => frameSize(s) * s.rate
export const validSpec = (s: SampleSpec): boolean =>
  s.format >= 0 && s.format < WIDTH.length && s.channels >= 1 && s.channels <= LIMIT.channels && s.rate >= 1 && s.rate <= LIMIT.rate

function mulaw (b: number): number {
  const u = ~b & 0xff
  const t = (((u & 0x0f) << 3) + 0x84) << ((u & 0x70) >> 4)
  return ((u & 0x80) !== 0 ? 0x84 - t : t - 0x84) / 32768
}
function alaw (b: number): number {
  const a = b ^ 0x55
  const seg = (a & 0x70) >> 4
  let t = (a & 0x0f) << 4
  t = seg === 0 ? t + 8 : (t + 0x108) << (seg - 1)
  return ((a & 0x80) !== 0 ? t : -t) / 32768
}

const s24 = (v: DataView, at: number, little: boolean): number => {
  const a = v.getUint8(at), b = v.getUint8(at + 1), c = v.getUint8(at + 2)
  const n = little ? a | (b << 8) | (c << 16) : c | (b << 8) | (a << 16)
  return (n << 8) / 2147483648
}

// A float sample is whatever the program wrote: what is no number, or far too loud, must not reach the shared mix.
const bounded = (x: number): number => x >= -LIMIT.gain && x <= LIMIT.gain ? x : x > 0 ? LIMIT.gain : x < 0 ? -LIMIT.gain : 0

type Read = (v: DataView, at: number) => number
const READ: Read[] = [
  (v, at) => (v.getUint8(at) - 128) / 128,
  (v, at) => alaw(v.getUint8(at)),
  (v, at) => mulaw(v.getUint8(at)),
  (v, at) => v.getInt16(at, true) / 32768,
  (v, at) => v.getInt16(at) / 32768,
  (v, at) => bounded(v.getFloat32(at, true)),
  (v, at) => bounded(v.getFloat32(at)),
  (v, at) => v.getInt32(at, true) / 2147483648,
  (v, at) => v.getInt32(at) / 2147483648,
  (v, at) => s24(v, at, true),
  (v, at) => s24(v, at, false),
  (v, at) => (v.getInt32(at, true) << 8) / 2147483648,
  (v, at) => (v.getInt32(at) << 8) / 2147483648,
]

const clamp = (x: number): number => x > 1 ? 1 : x < -1 ? -1 : x
const int = (x: number, scale: number): number => Math.min(scale - 1, Math.round(clamp(x) * scale))

function encodeLaw (x: number, expand: (b: number) => number): number {
  let best = 0, error = Infinity
  for (let b = 0; b < 256; b++) {
    const e = Math.abs(expand(b) - x)
    if (e < error) { error = e; best = b }
  }
  return best
}
const lawTables = new Map<number, Uint8Array>()
function law (format: number, x: number): number {
  let table = lawTables.get(format)
  if (table === undefined) {
    table = Uint8Array.from({ length: 4097 }, (_, i) => encodeLaw((i - 2048) / 2048, format === 1 ? alaw : mulaw))
    lawTables.set(format, table)
  }
  return table[Math.round(clamp(x) * 2048) + 2048]!
}

type Put = (v: DataView, at: number, x: number) => void
const put24 = (v: DataView, at: number, x: number, little: boolean): void => {
  const n = int(x, 8388608) & 0xffffff
  v.setUint8(at, little ? n & 255 : n >> 16)
  v.setUint8(at + 1, (n >> 8) & 255)
  v.setUint8(at + 2, little ? n >> 16 : n & 255)
}
const WRITE: Put[] = [
  (v, at, x) => { v.setUint8(at, int(x, 128) + 128) },
  (v, at, x) => { v.setUint8(at, law(1, x)) },
  (v, at, x) => { v.setUint8(at, law(2, x)) },
  (v, at, x) => { v.setInt16(at, int(x, 32768), true) },
  (v, at, x) => { v.setInt16(at, int(x, 32768)) },
  (v, at, x) => { v.setFloat32(at, x, true) },
  (v, at, x) => { v.setFloat32(at, x) },
  (v, at, x) => { v.setInt32(at, int(x, 2147483648), true) },
  (v, at, x) => { v.setInt32(at, int(x, 2147483648)) },
  (v, at, x) => { put24(v, at, x, true) },
  (v, at, x) => { put24(v, at, x, false) },
  (v, at, x) => { v.setInt32(at, int(x, 8388608), true) },
  (v, at, x) => { v.setInt32(at, int(x, 8388608)) },
]

// Positions as PulseAudio numbers them: 1 and 2 the front pair, 7 the LFE, 12 to 43 the auxiliaries, 45 up the top ones.
const FRONT_LEFT = 1, FRONT_RIGHT = 2
const LEFT = new Set([5, 8, 10, 45, 48]), RIGHT = new Set([6, 9, 11, 46, 49])
const silent = (position: number): boolean => position === 7 || (position >= 12 && position <= 43)

/** Which side each channel position goes to: [left, right] weights, for the volumes and what is recorded. */
function sides (position: number): [number, number] {
  if (position === FRONT_LEFT || LEFT.has(position)) return [1, 0]
  if (position === FRONT_RIGHT || RIGHT.has(position)) return [0, 1]
  return [0.707, 0.707]                                                                       // mono, centres, LFE, others
}

/**
 * Stereo weights for channels in this order, as a daemon's default remapping gives them: the front channel of a side is 1,
 * that side's others share a ninth, the centres share a half on each side, the LFE and auxiliaries are left out; each side
 * is then brought down to a sum of one.
 */
export function matrix (map: readonly number[]): { left: number[], right: number[] } {
  if (map.length === 1) return { left: [1], right: [1] }
  const centre = map.map(p => p !== FRONT_LEFT && p !== FRONT_RIGHT && !LEFT.has(p) && !RIGHT.has(p) && !silent(p))
  const share = (total: number, is: boolean[]): number[] => {
    const n = is.filter(Boolean).length
    return is.map(yes => yes ? total / n : 0)
  }
  const side = (front: number, others: Set<number>): number[] => {
    const fronts = map.map(p => p === front), rest = map.map(p => others.has(p))
    const lead = fronts.some(Boolean)
    const weights = [share(1, fronts), share(lead ? 1 / 9 : 1, rest), share(0.5, centre)]
    const out = map.map((_, i) => weights.reduce((sum, w) => sum + w[i]!, 0))
    const sum = out.reduce((a, b) => a + b, 0)
    return sum > 1 ? out.map(w => w / sum) : out
  }
  return { left: side(FRONT_LEFT, LEFT), right: side(FRONT_RIGHT, RIGHT) }
}

/** PulseAudio's volume to a linear factor: cubic. */
export const gain = (volume: number): number => Math.min(LIMIT.gain, (volume / VOLUME_NORM) ** 3)

/** The gain of each side under a volume per channel. */
export function sideGains (volumes: readonly number[], map: readonly number[]): [number, number] {
  const { left, right } = matrix(map)
  const side = (weights: number[]): number => {
    let sum = 0, weight = 0
    weights.forEach((w, i) => { sum += w * gain(volumes[i] ?? volumes[0] ?? VOLUME_NORM); weight += w })
    return weight === 0 ? 0 : sum / weight
  }
  return [side(left), side(right)]
}

/** Decodes whole frames of `bytes` into `data` from frame `at`, wrapping at `mask + 1` frames, one or two channels. */
export function decode (bytes: Uint8Array, spec: SampleSpec, map: readonly number[], data: Float32Array, at: number, mask: number): number {
  const width = WIDTH[spec.format]!, size = width * spec.channels, n = Math.floor(bytes.length / size)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const read = READ[spec.format]!
  // Two channels named the other way round, or both to one side, go through the matrix as any other layout does.
  if (spec.channels === 1 || (spec.channels === 2 && sides(map[0]!)[1] !== 1 && sides(map[1]!)[0] !== 1)) {
    for (let f = 0; f < n; f++) {
      const to = ((at + f) & mask) * spec.channels
      for (let c = 0; c < spec.channels; c++) data[to + c] = read(view, f * size + c * width)
    }
    return n
  }
  const { left, right } = matrix(map)
  for (let f = 0; f < n; f++) {
    let l = 0, r = 0
    for (let c = 0; c < spec.channels; c++) {
      const x = read(view, f * size + c * width)
      l += x * left[c]!
      r += x * right[c]!
    }
    const to = ((at + f) & mask) * 2
    data[to] = l
    data[to + 1] = r
  }
  return n
}

/** Encodes stereo frames, `[l, r, l, r, ...]`, as a stream of this spec and channel map. */
export function encode (stereo: Float32Array, spec: SampleSpec, map: readonly number[]): Uint8Array {
  const width = WIDTH[spec.format]!, size = width * spec.channels, n = stereo.length / 2
  const out = new Uint8Array(n * size)
  const view = new DataView(out.buffer)
  const write = WRITE[spec.format]!
  const weights = map.map(p => spec.channels === 1 ? [0.5, 0.5] : p === 0 || p === 3 ? [0.5, 0.5] : sides(p)[0] === 1 ? [1, 0] : sides(p)[1] === 1 ? [0, 1] : [0, 0])
  for (let f = 0; f < n; f++) {
    for (let c = 0; c < spec.channels; c++) {
      const [l, r] = weights[c]!
      write(view, f * size + c * width, stereo[f * 2]! * l! + stereo[f * 2 + 1]! * r!)
    }
  }
  return out
}
