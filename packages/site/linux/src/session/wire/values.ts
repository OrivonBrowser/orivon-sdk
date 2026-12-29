// Values of D-Bus types in JavaScript, read from and written to the wire format.
//   y n q i u h d: number   x t: bigint   b: boolean   s o g: string
//   ay: Uint8Array   other arrays: array   a{..}: Map   struct: array   v: Variant

import { alignment, isObjectPath, parseSignature, WireError, type Type } from './signature.js'

export class Variant {
  readonly signature: string
  readonly value: Value
  constructor (signature: string, value: Value) {
    this.signature = signature
    this.value = value
  }
}
export type Value = number | bigint | boolean | string | Uint8Array | Variant | readonly Value[] | ReadonlyMap<Value, Value>

export const MAX_ARRAY = 1 << 26
const MAX_VARIANT_DEPTH = 64
/** Elements of arrays that become a value each, in one message: an object costs far more than its bytes. */
export const MAX_ELEMENTS = 1 << 18
/** Values looked at in one message that is checked: a large one of small values would hold the page for seconds. */
export const MAX_CHECKED = 4 * MAX_ELEMENTS
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const encoder = new TextEncoder()

const FIXED: Partial<Record<string, number>> = { y: 1, n: 2, q: 2, i: 4, u: 4, h: 4, x: 8, t: 8, d: 8 }

export class Reader {
  at: number
  private elements = 0
  private checked = 0
  private readonly view: DataView
  private readonly bytes: Uint8Array
  private readonly little: boolean
  /** The bytes are only checked: no array is built, and no count of elements is kept. */
  private readonly checking: boolean
  constructor (bytes: Uint8Array, little: boolean, at = 0, checking = false) {
    this.bytes = bytes
    this.little = little
    this.at = at
    this.checking = checking
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  }

  align (to: number): void {
    const next = Math.ceil(this.at / to) * to
    if (next > this.bytes.length) throw new WireError('value past the end')
    while (this.at < next) if (this.bytes[this.at++] !== 0) throw new WireError('padding is not zero')
  }

  private take (length: number): number {
    const at = this.at
    if (length > this.bytes.length - at) throw new WireError('value past the end')
    this.at = at + length
    return at
  }

  byte (): number { return this.view.getUint8(this.take(1)) }
  uint32 (): number { this.align(4); return this.view.getUint32(this.take(4), this.little) }

  private string (length: number): string {
    const at = this.take(length + 1)
    if (this.bytes[at + length] !== 0) throw new WireError('string has no end')
    const slice = this.bytes.subarray(at, at + length)
    if (slice.includes(0)) throw new WireError('string holds a zero byte')
    try { return decoder.decode(slice) } catch { throw new WireError('string is not UTF-8') }
  }

  signature (): string { return this.string(this.byte()) }

  value (type: Type, depth = 0): Value {
    if (this.checking && ++this.checked > MAX_CHECKED) throw new WireError('too many values in one message')
    const code = type.code
    switch (code) {
      case 'y': return this.byte()
      case 'b': {
        const n = this.uint32()
        if (n > 1) throw new WireError('boolean is not 0 or 1')
        return n === 1
      }
      case 'n': this.align(2); return this.view.getInt16(this.take(2), this.little)
      case 'q': this.align(2); return this.view.getUint16(this.take(2), this.little)
      case 'i': this.align(4); return this.view.getInt32(this.take(4), this.little)
      case 'u': case 'h': return this.uint32()
      case 'x': this.align(8); return this.view.getBigInt64(this.take(8), this.little)
      case 't': this.align(8); return this.view.getBigUint64(this.take(8), this.little)
      case 'd': this.align(8); return this.view.getFloat64(this.take(8), this.little)
      case 's': return this.string(this.uint32())
      case 'o': {
        const path = this.string(this.uint32())
        if (!isObjectPath(path)) throw new WireError('not an object path')
        return path
      }
      case 'g': {
        const text = this.signature()
        parseSignature(text)
        return text
      }
      case 'v': {
        if (depth >= MAX_VARIANT_DEPTH) throw new WireError('variants nested too deep')
        const text = this.signature()
        const types = parseSignature(text)
        const inner = types[0]
        if (inner === undefined || types.length !== 1) throw new WireError('variant needs exactly one type')
        return new Variant(text, this.value(inner, depth + 1))
      }
      case 'r': case 'e': {
        this.align(8)
        return type.items.map((item) => this.value(item, depth))
      }
      default: return this.array(type.items[0] as Type, depth)
    }
  }

  private array (item: Type, depth: number): Value {
    const length = this.uint32()
    if (length > MAX_ARRAY) throw new WireError('array longer than 64 MiB')
    this.align(alignment(item.code))
    const end = this.at + length
    if (end > this.bytes.length) throw new WireError('array past the end')
    if (item.code === 'y' && !this.checking) return this.bytes.slice(this.take(length), end)
    // Numbers of one size need no look at each: any bytes are a value.
    const size = FIXED[item.code]
    if (this.checking && size !== undefined) {
      if (length % size !== 0) throw new WireError('array length does not match its elements')
      this.take(length)
      return []
    }
    const out: Value[] = []
    while (this.at < end) {
      if (this.checking) { this.value(item, depth); continue }
      if (++this.elements > MAX_ELEMENTS) throw new WireError('too many elements in one message')
      out.push(this.value(item, depth))
    }
    if (this.at !== end) throw new WireError('array length does not match its elements')
    if (item.code !== 'e') return out
    return new Map(out as [Value, Value][])
  }
}

export class Writer {
  private bytes = new Uint8Array(256)
  private view = new DataView(this.bytes.buffer)
  length = 0

  private reserve (more: number): number {
    const at = this.length
    if (at + more > this.bytes.length) {
      const grown = new Uint8Array(Math.max(this.bytes.length * 2, at + more))
      grown.set(this.bytes)
      this.bytes = grown
      this.view = new DataView(grown.buffer)
    }
    this.length = at + more
    return at
  }

  align (to: number): void { this.reserve(Math.ceil(this.length / to) * to - this.length) }
  byte (value: number): void { const at = this.reserve(1); this.bytes[at] = value }
  uint32 (value: number): void { this.align(4); const at = this.reserve(4); this.view.setUint32(at, value, true) }
  raw (data: Uint8Array): void { const at = this.reserve(data.length); this.bytes.set(data, at) }

  private string (text: string, short: boolean): void {
    const data = encoder.encode(text)
    if (short) this.byte(data.length)
    else this.uint32(data.length)
    this.raw(data)
    this.byte(0)
  }

  value (type: Type, value: Value): void {
    switch (type.code) {
      case 'y': this.byte(value as number); return
      case 'b': this.uint32(value === true ? 1 : 0); return
      case 'n': case 'q': {
        this.align(2); const at = this.reserve(2)
        if (type.code === 'n') this.view.setInt16(at, value as number, true)
        else this.view.setUint16(at, value as number, true)
        return
      }
      case 'i': { this.align(4); const at = this.reserve(4); this.view.setInt32(at, value as number, true); return }
      case 'u': case 'h': this.uint32(value as number); return
      case 'x': case 't': case 'd': {
        this.align(8); const at = this.reserve(8)
        if (type.code === 'd') this.view.setFloat64(at, value as number, true)
        else if (type.code === 'x') this.view.setBigInt64(at, value as bigint, true)
        else this.view.setBigUint64(at, value as bigint, true)
        return
      }
      case 's': case 'o': this.string(value as string, false); return
      case 'g': this.string(value as string, true); return
      case 'v': {
        const variant = value as Variant
        this.string(variant.signature, true)
        this.value(parseSignature(variant.signature)[0] as Type, variant.value)
        return
      }
      case 'r': case 'e': {
        this.align(8)
        const fields = value as readonly Value[]
        type.items.forEach((item, i) => this.value(item, fields[i] as Value))
        return
      }
      default: this.array(type.items[0] as Type, value)
    }
  }

  private array (item: Type, value: Value): void {
    this.uint32(0)
    const lengthAt = this.length - 4
    this.align(alignment(item.code))
    const start = this.length
    if (value instanceof Uint8Array && item.code === 'y') this.raw(value)
    else if (value instanceof Map) for (const entry of value) this.value(item, entry as readonly Value[])
    else for (const element of value as readonly Value[]) this.value(item, element)
    this.view.setUint32(lengthAt, this.length - start, true)
  }

  take (): Uint8Array { return this.bytes.subarray(0, this.length) }
}

export function marshal (signature: string, values: readonly Value[]): Uint8Array {
  const types = parseSignature(signature)
  if (types.length !== values.length) throw new WireError(`${values.length} values for signature "${signature}"`)
  const writer = new Writer()
  types.forEach((type, i) => writer.value(type, values[i] as Value))
  return writer.take()
}

export function unmarshal (signature: string, bytes: Uint8Array, little: boolean): Value[] {
  const reader = new Reader(bytes, little)
  const values = parseSignature(signature).map((type) => reader.value(type))
  if (reader.at !== bytes.length) throw new WireError('body is longer than its signature')
  return values
}

/** Throws `WireError` unless the bytes are what the signature says, building nothing. */
export function validate (signature: string, bytes: Uint8Array, little: boolean): void {
  const reader = new Reader(bytes, little, 0, true)
  for (const type of parseSignature(signature)) reader.value(type)
  if (reader.at !== bytes.length) throw new WireError('body is longer than its signature')
}

/** The arguments a match rule can name: each of the first 64 that is a string or a path, however large the rest is. */
export function stringArgs (signature: string, bytes: Uint8Array, little: boolean): (string | undefined)[] {
  const reader = new Reader(bytes, little, 0, true)
  return parseSignature(signature).slice(0, 64).map((type) => {
    const value = reader.value(type)
    return type.code === 's' || type.code === 'o' ? value as string : undefined
  })
}

export const vs = (value: string): Variant => new Variant('s', value)
export const vu = (value: number): Variant => new Variant('u', value)
export const vb = (value: boolean): Variant => new Variant('b', value)
