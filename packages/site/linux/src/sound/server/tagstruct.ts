// PulseAudio's tagged values: each begins with a letter that names its type, numbers big-endian.
import { LIMIT, ProtocolError } from './protocol.ts'

export interface SampleSpec { format: number, channels: number, rate: number }
export type Proplist = Map<string, Uint8Array>

const utf8 = new TextEncoder()
const decoder = new TextDecoder()

export class Writer {
  private bytes = new Uint8Array(256)
  private view = new DataView(this.bytes.buffer)
  private length = 0

  private room (n: number): number {
    if (this.length + n > this.bytes.length) {
      const next = new Uint8Array(Math.max(this.bytes.length * 2, this.length + n))
      next.set(this.bytes.subarray(0, this.length))
      this.bytes = next
      this.view = new DataView(next.buffer)
    }
    const at = this.length
    this.length += n
    return at
  }

  private tag (letter: string): this { const at = this.room(1); this.bytes[at] = letter.charCodeAt(0); return this }
  private raw8 (v: number): this { const at = this.room(1); this.bytes[at] = v; return this }
  private raw32 (v: number): this { const at = this.room(4); this.view.setUint32(at, v >>> 0); return this }
  private raw64 (v: number | bigint): this { const at = this.room(8); this.view.setBigInt64(at, BigInt.asIntN(64, BigInt(v))); return this }
  private blob (v: Uint8Array): this { const at = this.room(v.length); this.bytes.set(v, at); return this }

  u32 (v: number): this { return this.tag('L').raw32(v) }
  u8 (v: number): this { return this.tag('B').raw8(v) }
  u64 (v: number): this { return this.tag('R').raw64(Math.round(v)) }
  s64 (v: number): this { return this.tag('r').raw64(Math.round(v)) }
  usec (v: number): this { return this.tag('U').raw64(Math.round(v)) }
  volume (v: number): this { return this.tag('V').raw32(v) }
  bool (v: boolean): this { return this.tag(v ? '1' : '0') }
  timeval (sec: number, usec: number): this { return this.tag('T').raw32(sec).raw32(usec) }
  string (v: string | null): this {
    if (v === null) return this.tag('N')
    return this.tag('t').blob(utf8.encode(v)).raw8(0)
  }

  arbitrary (v: Uint8Array): this { return this.tag('x').raw32(v.length).blob(v) }
  spec (s: SampleSpec): this { return this.tag('a').raw8(s.format).raw8(s.channels).raw32(s.rate) }
  map (positions: readonly number[]): this {
    this.tag('m').raw8(positions.length)
    for (const p of positions) this.raw8(p)
    return this
  }

  cvolume (values: readonly number[]): this {
    this.tag('v').raw8(values.length)
    for (const v of values) this.raw32(v)
    return this
  }

  proplist (props: Proplist): this {
    this.tag('P')
    for (const [key, value] of props) this.string(key).u32(value.length).arbitrary(value)
    return this.string(null)
  }

  format (encoding: number, props: Proplist): this { return this.tag('f').u8(encoding).proplist(props) }
  done (): Uint8Array { return this.bytes.subarray(0, this.length) }
}

/** `add` merged into `into`, as long as the whole stays within what one object may hold; what does not fit is left out. */
export function merged (into: Proplist, add: Proplist): Proplist {
  const out = new Map(into)
  let bytes = [...out].reduce((sum, [k, v]) => sum + k.length + v.length, 0)
  for (const [k, v] of add) {
    const old = out.get(k)
    const next = bytes + v.length - (old?.length ?? -k.length)
    if (next > LIMIT.props || (old === undefined && out.size >= LIMIT.proplist)) continue
    out.set(k, v)
    bytes = next
  }
  return out
}

export function props (entries: Record<string, string>): Proplist {
  return new Map(Object.entries(entries).map(([k, v]) => [k, utf8.encode(v + '\0')]))
}
export const text = (value: Uint8Array | undefined): string | undefined =>
  value === undefined ? undefined : decoder.decode(value.at(-1) === 0 ? value.subarray(0, -1) : value)

export class Reader {
  private at = 0
  private readonly view: DataView
  private readonly bytes: Uint8Array

  constructor (bytes: Uint8Array) {
    this.bytes = bytes
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  }

  get done (): boolean { return this.at === this.bytes.length }

  private take (n: number): number {
    if (n < 0 || this.at + n > this.bytes.length) throw new ProtocolError('a message is shorter than what it holds')
    const at = this.at
    this.at += n
    return at
  }

  private expect (letter: string): void {
    if (this.bytes[this.take(1)] !== letter.charCodeAt(0)) throw new ProtocolError(`a value of type ${letter} was expected`)
  }

  private raw8 (): number { return this.bytes[this.take(1)]! }
  private raw32 (): number { return this.view.getUint32(this.take(4)) }

  u32 (): number { this.expect('L'); return this.raw32() }
  u8 (): number { this.expect('B'); return this.raw8() }
  s64 (): number { this.expect('r'); return Number(this.view.getBigInt64(this.take(8))) }
  bool (): boolean {
    const c = this.raw8()
    if (c !== 0x31 && c !== 0x30) throw new ProtocolError('a truth value was expected')
    return c === 0x31
  }

  timeval (): { sec: number, usec: number } { this.expect('T'); return { sec: this.raw32(), usec: this.raw32() } }

  string (): string | null {
    const c = this.raw8()
    if (c === 0x4e) return null
    if (c !== 0x74) throw new ProtocolError('a string was expected')
    const end = this.bytes.indexOf(0, this.at)
    if (end < 0 || end - this.at > LIMIT.value) throw new ProtocolError('a string does not end')
    const at = this.take(end + 1 - this.at)
    return decoder.decode(this.bytes.subarray(at, end))
  }

  arbitrary (): Uint8Array {
    this.expect('x')
    const n = this.raw32()
    if (n > LIMIT.value) throw new ProtocolError('a value is too long')
    const at = this.take(n)
    return this.bytes.slice(at, at + n)
  }

  spec (): SampleSpec { this.expect('a'); return { format: this.raw8(), channels: this.raw8(), rate: this.raw32() } }

  private list (letter: string, width: 1 | 4): number[] {
    this.expect(letter)
    const n = this.raw8()
    if (n > LIMIT.channels) throw new ProtocolError('too many channels')
    return Array.from({ length: n }, () => width === 1 ? this.raw8() : this.raw32())
  }

  map (): number[] { return this.list('m', 1) }
  cvolume (): number[] { return this.list('v', 4) }

  proplist (): Proplist {
    this.expect('P')
    const out: Proplist = new Map()
    for (let key = this.string(); key !== null; key = this.string()) {
      if (out.size >= LIMIT.proplist) throw new ProtocolError('too many properties')
      const length = this.u32()
      const value = this.arbitrary()
      if (value.length !== length) throw new ProtocolError('a property has the wrong length')
      out.set(key, value)
    }
    return out
  }

  format (): { encoding: number, props: Proplist } { this.expect('f'); return { encoding: this.u8(), props: this.proplist() } }
}
