// Reading and writing messages of the wire format. Every length is checked against the message.
import type { Message } from './object.js'

/** libwayland's own limit of one message. */
export const MAX_MESSAGE = 4096
const text = new TextEncoder()
const utf8 = new TextDecoder()

export class Malformed extends Error {}

/** Reads the arguments of one message. `body` is the message without its header. */
export class Reader {
  private at = 0
  private readonly view: DataView
  private readonly body: Uint8Array
  constructor (body: Uint8Array) {
    this.body = body
    this.view = new DataView(body.buffer, body.byteOffset, body.byteLength)
  }

  private take (bytes: number): number {
    const at = this.at
    // A length near 2^32 is negative once padded: it must not move back.
    if (bytes < 0 || at + bytes > this.body.byteLength) throw new Malformed('the message is shorter than its arguments')
    this.at = at + bytes
    return at
  }

  int (): number { return this.view.getInt32(this.take(4), true) }
  uint (): number { return this.view.getUint32(this.take(4), true) }
  fixed (): number { return this.int() / 256 }

  array (): Uint8Array {
    const length = this.uint()
    if (length > MAX_MESSAGE) throw new Malformed(`an array of ${length} bytes`)
    const at = this.take((length + 3) & ~3)
    return this.body.slice(at, at + length)
  }

  string (): string | null {
    const length = this.uint()
    if (length === 0) return null
    if (length > MAX_MESSAGE) throw new Malformed(`a string of ${length} bytes`)
    const at = this.take((length + 3) & ~3)
    if (this.body[at + length - 1] !== 0) throw new Malformed('a string does not end in NUL')
    return utf8.decode(this.body.subarray(at, at + length - 1))
  }

  end (): void {
    if (this.at !== this.body.byteLength) throw new Malformed('the message is longer than its arguments')
  }
}

export interface Encoded { bytes: Uint8Array, fds: unknown[] }

/** One event. `args` follow the message's signature; an object is anything with an `id`. */
export function encode (object: number, opcode: number, message: Message, args: readonly unknown[]): Encoded {
  const words: (number | Uint8Array)[] = []
  const fds: unknown[] = []
  let size = 8
  const block = (data: Uint8Array, length: number): void => {
    words.push(length, data)
    size += 4 + ((data.byteLength + 3) & ~3)
  }
  let n = 0
  for (const letter of message[1]) {
    if (letter === '?') continue
    const value = args[n++]
    if (letter === 'h') fds.push(value)
    else if (letter === 's') {
      if (value === null) block(new Uint8Array(0), 0)
      else {
        // Long strings (titles, names) are cut so that the message stays within the limit.
        const data = text.encode(String(value).slice(0, 1000) + '\0')
        block(data, data.byteLength)
      }
    } else if (letter === 'a') {
      const data = value as Uint8Array
      block(data, data.byteLength)
    } else {
      const word = letter === 'o' || letter === 'n' ? (value === null ? 0 : (value as { id: number }).id) : Number(value)
      words.push(letter === 'f' ? Math.round(word * 256) : word)
      size += 4
    }
  }
  if (size > MAX_MESSAGE) throw new Malformed(`an event of ${size} bytes`)
  const bytes = new Uint8Array(size)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, object, true)
  view.setUint32(4, size * 65536 + opcode, true)
  let at = 8
  for (const word of words) {
    if (typeof word === 'number') {
      view.setUint32(at, word >>> 0, true)
      at += 4
    } else {
      bytes.set(word, at)
      at += (word.byteLength + 3) & ~3
    }
  }
  return { bytes, fds }
}
