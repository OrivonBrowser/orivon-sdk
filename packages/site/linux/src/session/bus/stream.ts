// The bytes a connection sends, cut into messages.

import { MAX_MESSAGE, messageLength } from '../wire/message.js'
import { WireError } from '../wire/signature.js'

export class MessageStream {
  private chunks: Uint8Array[] = []
  private size = 0
  private need = 16
  private known = false

  push (bytes: Uint8Array): void {
    if (bytes.length === 0) return
    this.chunks.push(bytes)
    this.size += bytes.length
    if (this.size > MAX_MESSAGE * 2) throw new WireError('too much not yet taken')
  }

  private peek (length: number): Uint8Array {
    const first = this.chunks[0] as Uint8Array
    if (first.length >= length) return first.subarray(0, length)
    const out = new Uint8Array(length)
    let at = 0
    for (const chunk of this.chunks) {
      if (at === length) break
      const part = chunk.subarray(0, length - at)
      out.set(part, at)
      at += part.length
    }
    return out
  }

  /** Bytes held for a message that is not whole yet. */
  get buffered (): number { return this.size }

  private drop (length: number): void {
    this.size -= length
    let whole = 0
    while (length > 0) {
      const first = this.chunks[whole] as Uint8Array
      if (first.length > length) { this.chunks[whole] = first.subarray(length); break }
      length -= first.length
      whole++
    }
    // All at once: one message may have come a byte at a time.
    this.chunks.splice(0, whole)
  }

  /** The next whole message, or nothing yet. */
  next (): Uint8Array | undefined {
    if (!this.known) {
      if (this.size < 16) return undefined
      this.need = messageLength(this.peek(16))
      this.known = true
    }
    if (this.size < this.need) return undefined
    const out = this.peek(this.need)
    this.drop(this.need)
    this.known = false
    return out
  }
}
