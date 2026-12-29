// The stream of a connection, cut into frames: 20 bytes of description (length, channel, offset, flags), then the payload.
// A packet (channel NONE) is gathered whole; samples are handed on as they arrive, so they are copied once, into their ring.
import { LIMIT, NONE, ProtocolError } from './protocol.ts'

export interface Sink {
  packet (bytes: Uint8Array): void
  samples (channel: number, seek: number, offset: number, bytes: Uint8Array, first: boolean): void
}

const SHM_FLAGS = 0xff000000

export class Frames {
  private readonly head = new Uint8Array(20)
  private headLength = 0
  private left = 0
  private channel = NONE
  private seek = 0
  private offset = 0
  private packet: Uint8Array | undefined
  private first = true
  private readonly sink: Sink

  constructor (sink: Sink) { this.sink = sink }

  push (bytes: Uint8Array): void {
    let at = 0
    while (at < bytes.length) {
      if (this.headLength < 20) {
        const n = Math.min(20 - this.headLength, bytes.length - at)
        this.head.set(bytes.subarray(at, at + n), this.headLength)
        this.headLength += n
        at += n
        if (this.headLength === 20) this.begin()
        continue
      }
      const n = Math.min(this.left, bytes.length - at)
      const part = bytes.subarray(at, at + n)
      at += n
      this.left -= n
      if (this.packet !== undefined) this.packet.set(part, this.packet.length - this.left - n)
      else {
        this.sink.samples(this.channel, this.seek, this.offset, part, this.first)
        this.first = false
      }
      if (this.left === 0) this.end()
    }
  }

  private begin (): void {
    const view = new DataView(this.head.buffer)
    const length = view.getUint32(0)
    const flags = view.getUint32(16)
    this.channel = view.getUint32(4)
    if ((flags & SHM_FLAGS) !== 0) throw new ProtocolError('shared memory frames were not offered')
    const isPacket = this.channel === NONE
    if (length > (isPacket ? LIMIT.packet : LIMIT.memblock) || (isPacket && length === 0)) throw new ProtocolError('a frame of a wrong length')
    this.seek = flags & 0xff
    this.offset = Number(view.getBigInt64(8))
    this.left = length
    this.first = true
    this.packet = isPacket ? new Uint8Array(length) : undefined
    if (length === 0) this.end()
  }

  private end (): void {
    const packet = this.packet
    this.packet = undefined
    this.headLength = 0
    if (packet !== undefined) this.sink.packet(packet)
  }
}

export function frame (channel: number, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(20 + payload.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, payload.length)
  view.setUint32(4, channel)
  out.set(payload, 20)
  return out
}
