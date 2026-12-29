// One texel of a clear colour, for the images nothing can be drawn to (snorm, packed floats): their clear is
// written. `words` is VkClearColorValue: floats, unsigned or signed, as the format reads them.

const half = (v: number): number => {
  const f = new Float32Array([v]), bits = new Uint32Array(f.buffer)[0] as number
  const sign = (bits >>> 16) & 0x8000, exp = ((bits >>> 23) & 0xff) - 112, man = bits & 0x7fffff
  if (exp >= 31) return sign | 0x7c00 | (Number.isNaN(v) ? 1 : 0)
  if (exp <= 0) return exp < -10 ? sign : sign | (((man | 0x800000) >>> (14 - exp)) + (((man | 0x800000) >>> (13 - exp)) & 1))
  return sign | ((exp << 10) + (man >>> 13) + ((man >>> 12) & 1))
}
const clamp = (v: number, low: number, high: number): number => Number.isNaN(v) ? 0 : Math.min(high, Math.max(low, v))
/** An unsigned float of `m` mantissa bits and 5 of exponent, as B10G11R11 has them. */
const small = (v: number, m: number): number => (half(clamp(v, 0, 65024)) + (1 << (9 - m))) >>> (10 - m)

function shared (r: number, g: number, b: number): number {
  const c = [r, g, b].map(v => clamp(v, 0, 65408))
  const most = Math.max(...c)
  let exp = Math.max(-16, Math.floor(Math.log2(most || 1e-30))) + 16
  if (Math.floor(most / 2 ** (exp - 24) + 0.5) === 512) exp++
  const [x = 0, y = 0, z = 0] = c.map(v => Math.floor(v / 2 ** (exp - 24) + 0.5))
  return (x | (y << 9) | (z << 18) | (exp << 27)) >>> 0
}

/** The texel's bytes, or undefined for a format not written here. */
export function texelOf (format: GPUTextureFormat, words: Uint32Array): Uint8Array | undefined {
  const f = new Float32Array(words.slice().buffer)
  const [r = 0, g = 0, b = 0, a = 0] = f
  if (format === 'rg11b10ufloat') return new Uint8Array(new Uint32Array([(small(r, 6) | (small(g, 6) << 11) | (small(b, 5) << 22)) >>> 0]).buffer)
  if (format === 'rgb9e5ufloat') return new Uint8Array(new Uint32Array([shared(r, g, b)]).buffer)
  if (format === 'rgb10a2uint' || format === 'rgb10a2unorm') {
    const [x = 0, y = 0, z = 0, w = 0] = format === 'rgb10a2uint' ? words : [r, g, b, a].map((v, i) => Math.round(clamp(v, 0, 1) * (i < 3 ? 1023 : 3)))
    return new Uint8Array(new Uint32Array([((x & 1023) | ((y & 1023) << 10) | ((z & 1023) << 20) | ((w & 3) << 30)) >>> 0]).buffer)
  }
  const match = /^(r|rg|rgba|bgra)(8|16|32)(unorm|snorm|uint|sint|float)(-srgb)?$/.exec(format)
  if (match === null) return undefined
  const [, channels = '', width = '8', kind = '', srgb] = match
  const order = channels === 'bgra' ? [2, 1, 0, 3] : [0, 1, 2, 3].slice(0, channels.length)
  const gamma = (v: number, i: number): number => srgb === undefined || i === 3 ? v : v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055
  const values = order.map(i => {
    if (kind === 'uint' || kind === 'sint') return words[i] as number
    if (kind === 'unorm') return Math.round(gamma(clamp(f[i] as number, 0, 1), i) * 255)
    if (kind === 'snorm') return Math.round(clamp(f[i] as number, -1, 1) * 127)
    return width === '16' ? half(f[i] as number) : words[i] as number
  })
  const typed = width === '8' ? Uint8Array.from(values) : width === '16' ? Uint16Array.from(values) : Uint32Array.from(values)
  return new Uint8Array(typed.buffer)
}
