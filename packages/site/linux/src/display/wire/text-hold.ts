// Text from the browser's input method while keys are on their way to the program. A program inserts committed text the
// moment it reads it, and a key only when its turn comes in the program's event queue: a busy one would put an accented
// letter in front of what was typed before it. So the text waits until the program has answered two pings in turn: it
// reads its connection again only once its queue is empty, so the second answer comes after the keys were handled. What
// comes behind waits with it.
import type { InputEvent } from '../../seams.js'
import type { Client } from './client.js'
import type { Server } from './server.js'
import type { XdgSurface } from './xdg.js'

/** The longest a text waits: a program that does not answer reads nothing either. */
const LIMIT_MS = 2000
const ROUNDS = 2
const MOST = 256

export class TextHold {
  private queue: InputEvent[] = []
  private timer: ReturnType<typeof setTimeout> | undefined
  /** The program that was sent keys it may not have handled yet. */
  private behind: Client | undefined
  private rounds = 0
  private ping: number | undefined

  private readonly server: Server
  private readonly deliver: (event: InputEvent) => void
  constructor (server: Server, deliver: (event: InputEvent) => void) {
    this.server = server
    this.deliver = deliver
  }

  keySent (client: Client): void {
    this.behind = client
    this.rounds = ROUNDS
  }

  private shell (): XdgSurface | undefined {
    const window = this.server.seat.keyboard.entered
    if (window === undefined || window.surface.resource.client !== this.behind) return undefined
    return window.surface.toplevel?.xdg ?? this.server.popupOf(window)?.xdg
  }

  private round (): boolean {
    const xdg = this.shell()
    if (xdg === undefined) return false
    this.ping = this.server.serial()
    xdg.ping(this.ping)
    return true
  }

  /** Whether the event is kept for later: a text behind keys, and everything behind one. */
  keeps (event: InputEvent): boolean {
    if (this.queue.length === 0) {
      if (event.type !== 'text' || this.rounds === 0 || !this.round()) return false
      this.timer = setTimeout(() => { this.flush() }, LIMIT_MS)
    }
    this.queue.push(event)
    if (this.queue.length > MOST) this.flush()
    return true
  }

  pong (serial: number): void {
    if (serial !== this.ping) return
    this.ping = undefined
    if (--this.rounds > 0 && this.queue.length > 0 && this.round()) return
    // The keys that waited go out now, and a text behind them waits for these in its turn.
    for (const event of this.take()) if (!this.keeps(event)) this.deliver(event)
  }

  private take (): InputEvent[] {
    clearTimeout(this.timer)
    this.ping = undefined
    this.rounds = 0
    return this.queue.splice(0)
  }

  /** Everything goes now. */
  flush (): void {
    for (const event of this.take()) this.deliver(event)
  }

  drop (): void {
    clearTimeout(this.timer)
    this.queue = []
    this.rounds = 0
  }
}
