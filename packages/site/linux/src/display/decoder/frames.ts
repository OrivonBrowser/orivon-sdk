// A decoder's side of the finished frames: they are transferred to the display Worker, and what a program may have
// drawn ahead of the commits that show them is bounded.
import type { Frames } from '../gl/calls-egl.ts'
import type { FromDecoder } from './protocol.ts'

/** Frames a program may have drawn that no commit has taken yet, before its next swap waits, as for a free buffer on Linux. */
export const AHEAD = 3
/** The wait of a program that draws and never commits. */
const SHOWN_MS = 1000

const connectionOf = (token: number): number => Math.floor(token / 2 ** 32)

export class Sent implements Frames {
  /** Posted and not yet taken or dropped by the display, by connection. */
  private readonly untaken = new Map<number, number>()
  private readonly watchers = new Map<number, (quiet: boolean) => void>()
  private readonly hushed = new Set<number>()
  private readonly held = new Map<number, () => void>()

  private readonly post: (message: FromDecoder, transfer?: Transferable[]) => void
  constructor (post: (message: FromDecoder, transfer?: Transferable[]) => void) {
    this.post = post
  }

  set (token: number, bitmap: ImageBitmap): void {
    const conn = connectionOf(token)
    this.untaken.set(conn, (this.untaken.get(conn) ?? 0) + 1)
    this.post({ type: 'frame', token, bitmap }, [bitmap])
  }

  lost (text: string): void { this.post({ type: 'lost', text }) }

  /** The display is done with a frame: a commit took it, or it made way for newer ones. */
  shown (token: number): void {
    const conn = connectionOf(token), left = this.untaken.get(conn)
    if (left === undefined) return
    this.untaken.set(conn, left - 1)
    if (left - 1 < AHEAD) this.held.get(conn)?.()
  }

  watch (high: number, told: (quiet: boolean) => void): () => void {
    this.watchers.set(high, told)
    this.post({ type: 'watch', high })
    if (this.hushed.has(high)) told(true)
    return () => {
      this.watchers.delete(high); this.hushed.delete(high); this.untaken.delete(high)
      this.post({ type: 'unwatch', high })
    }
  }

  unseen (high: number, on: boolean): void {
    if (!this.watchers.has(high)) return
    if (on) this.hushed.add(high); else this.hushed.delete(high)
    this.watchers.get(high)?.(on)
  }

  /**
   * Where `conn` is `AHEAD` frames ahead: resolves when one was taken. A program draws over one connection and commits
   * over another, and without this the frames it has drawn are closed before their commit names them.
   */
  room (conn: number, ms = SHOWN_MS): Promise<void> | undefined {
    if ((this.untaken.get(conn) ?? 0) < AHEAD) return undefined
    return new Promise(resolve => {
      const done = (): void => { clearTimeout(timer); this.held.delete(conn); resolve() }
      const timer = setTimeout(done, ms)
      this.held.set(conn, done)
    })
  }
}
