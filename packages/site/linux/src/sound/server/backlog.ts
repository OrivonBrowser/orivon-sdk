// What a connection has sent that the program has not read yet. A program that records and does not read keeps the newest
// samples and loses the oldest, as with a PulseAudio daemon; the rest of the protocol is never held back.
import { LIMIT } from './protocol.ts'

export class Backlog {
  private unread = 0
  /** Set by the first word from the kernel: without it nothing is held, since nothing would ever be released. */
  private told = false
  private readonly held = new Map<number, Uint8Array[]>()
  private total = 0
  private readonly send: (bytes: Uint8Array) => void

  constructor (send: (bytes: Uint8Array) => void) { this.send = send }

  /** Bytes of this connection that went to the kernel. */
  sent (bytes: number): void { this.unread += bytes }

  /** The program has read `bytes`. */
  read (bytes: number): void {
    this.told = true
    this.unread = Math.max(0, this.unread - bytes)
    this.flush()
  }

  /** Sends a frame of samples of `channel`, or keeps it. `most`: what this stream may keep, `window`: what may be unread. */
  push (channel: number, frame: Uint8Array, most: number, window: number): void {
    const queue = this.held.get(channel)
    const room = Math.max(LIMIT.window, window)
    if (queue === undefined && (!this.told || this.unread < room)) { this.send(frame); return }
    const list = queue ?? []
    if (queue === undefined) this.held.set(channel, list)
    list.push(frame)
    this.total += frame.length
    let kept = list.reduce((sum, f) => sum + f.length, 0)
    while (list.length > 1 && (kept > most || this.total > LIMIT.held)) {
      const old = list.shift()!
      kept -= old.length
      this.total -= old.length
    }
  }

  private flush (): void {
    for (const [channel, list] of this.held) {
      while (list.length > 0 && this.unread < LIMIT.window) {
        const next = list.shift()!
        this.total -= next.length
        this.send(next)
      }
      if (list.length === 0) this.held.delete(channel)
    }
  }

  drop (channel: number): void {
    for (const f of this.held.get(channel) ?? []) this.total -= f.length
    this.held.delete(channel)
  }

  /** Bytes kept back now. */
  get kept (): number { return this.total }
}
