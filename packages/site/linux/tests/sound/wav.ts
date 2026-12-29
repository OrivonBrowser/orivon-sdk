// Test sounds: a WAV of a tone, and what a recording holds.
export function tone (rate: number, channels: number, seconds: number, hz: number, level = 0.5): Int16Array {
  const out = new Int16Array(Math.round(rate * seconds) * channels)
  for (let i = 0; i < out.length; i++) out[i] = Math.round(level * 32767 * Math.sin(2 * Math.PI * hz * Math.floor(i / channels) / rate))
  return out
}

export function wav (samples: Int16Array, rate: number, channels: number): Uint8Array {
  const data = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength)
  const out = new Uint8Array(44 + data.length)
  const view = new DataView(out.buffer)
  const tag = (at: number, text: string): void => { for (let i = 0; i < 4; i++) out[at + i] = text.charCodeAt(i) }
  tag(0, 'RIFF'); view.setUint32(4, 36 + data.length, true); tag(8, 'WAVE'); tag(12, 'fmt ')
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, channels, true)
  view.setUint32(24, rate, true); view.setUint32(28, rate * channels * 2, true)
  view.setUint16(32, channels * 2, true); view.setUint16(34, 16, true)
  tag(36, 'data'); view.setUint32(40, data.length, true)
  out.set(data, 44)
  return out
}

/** The loudest sample and the pitch, by zero crossings, of one channel once the leading silence is past. */
export function measure (samples: Float32Array, rate: number): { peak: number, hz: number, seconds: number } {
  let from = 0, to = samples.length
  while (from < to && Math.abs(samples[from]!) < 1e-3) from++
  while (to > from && Math.abs(samples[to - 1]!) < 1e-3) to--
  let peak = 0, crossings = 0
  for (let i = from; i < to; i++) {
    peak = Math.max(peak, Math.abs(samples[i]!))
    if (i > from && samples[i - 1]! < 0 && samples[i]! >= 0) crossings++
  }
  return { peak, hz: crossings / ((to - from) / rate), seconds: (to - from) / rate }
}
