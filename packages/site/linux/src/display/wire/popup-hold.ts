// Input while a program has a popup. A program closes a popup while input is on its way to it (a list of completions
// that no longer match, a menu bar crossed with the button held), and drops what arrives for a surface it has
// destroyed. So a press, a release, a turn of the wheel and a key for a popup wait until the program has answered a
// ping behind what it was last sent and has had a moment to act on it; where it closed the popup meanwhile, they go to
// what is there next. What comes behind a waiting event waits with it, so the order is kept. Nothing waits where no
// popup is shown, nor where the program was quiet for that moment already. The moment counts from the answer alone: a
// program that draws all the time asks something every few milliseconds.
import type { InputEvent } from '../../seams.js'
import type { Client } from './client.js'
import type { Popup } from './popup.js'
import type { Server } from './server.js'

/** How long after its answer the program has to act, the longest an event waits, and how many wait. A program too busy
 *  to answer reads no input either, so waiting for one on a loaded machine loses nothing. */
const ACT_MS = 30
const LIMIT_MS = 2000
const MOST = 256

/** The program last sent something while it had a popup, and the ping behind that until it is answered. */
interface Sent { client: Client, at: number, ping: number | undefined, again: boolean, answered: number }

export class PopupHold {
  private queue: { event: InputEvent, until: number }[] = []
  private timer: ReturnType<typeof setTimeout> | undefined
  private sent: Sent | undefined

  private readonly server: Server
  private readonly deliver: (event: InputEvent) => void
  constructor (server: Server, deliver: (event: InputEvent) => void) {
    this.server = server
    this.deliver = deliver
  }

  private popup (client: Client): Popup | undefined {
    for (const popup of this.server.popups) if (popup.resource.client === client && popup.xdg.window !== undefined) return popup
    return undefined
  }

  private ping (client: Client): number | undefined {
    const popup = this.popup(client)
    if (popup === undefined) return undefined
    const serial = this.server.serial()
    popup.xdg.ping(serial)
    return serial
  }

  /** A program was sent input: the ping behind it says when it has read it. One ping is on its way at a time. */
  mark (client: Client): void {
    const now = performance.now()
    const sent = this.sent
    if (sent?.client === client && sent.ping !== undefined) {
      sent.at = now
      sent.again = true
      return
    }
    const ping = this.ping(client)
    if (ping !== undefined) this.sent = { client, at: now, ping, again: false, answered: now }
  }

  pong (serial: number): void {
    const sent = this.sent
    if (sent === undefined || sent.ping !== serial) return
    sent.ping = sent.again ? this.ping(sent.client) : undefined
    sent.again = false
    sent.answered = performance.now()
    this.run()
  }

  private over (x: number, y: number): boolean {
    const hit = this.server.renderer.hit(x, y)
    const surface = hit === undefined ? undefined : this.server.surfaces.get(hit.surface)
    return surface !== undefined && this.server.windows.windowOf(surface)?.role === 'popup'
  }

  /** Whether the event is for a popup, which its program may be closing. */
  private aimed (event: InputEvent): boolean {
    const seat = this.server.seat
    if (event.type === 'key') return event.down && seat.keyboard.entered?.role === 'popup'
    if (event.type === 'wheel') return this.over(event.x, event.y)
    if (event.type === 'touch') return event.kind === 'down' && this.over(event.x, event.y)
    if (event.type !== 'pointer' || event.kind === 'move' || event.kind === 'leave') return false
    if (this.over(event.x, event.y)) return true
    // A release goes where the pointer's events go, wherever it is by now.
    const focus = seat.pointer.focus?.surface
    return event.kind === 'up' && focus !== undefined && this.server.windows.windowOf(focus)?.role === 'popup'
  }

  private wait (event: InputEvent, until: number): number {
    const sent = this.sent
    if (sent === undefined || !this.aimed(event) || this.popup(sent.client) === undefined) return 0
    const now = performance.now()
    const left = Math.min(sent.at + LIMIT_MS, until) - now
    return Math.max(0, sent.ping !== undefined ? left : Math.min(left, sent.answered + ACT_MS - now))
  }

  /** Whether the event is kept for later: one that must wait, and everything behind one. */
  keeps (event: InputEvent): boolean {
    const until = performance.now() + LIMIT_MS
    if (this.queue.length === 0 && this.wait(event, until) === 0) return false
    this.queue.push({ event, until })
    if (this.queue.length > MOST) this.flush()
    else if (this.timer === undefined) this.run()
    return true
  }

  private run (): void {
    clearTimeout(this.timer)
    this.timer = undefined
    for (let head = this.queue[0]; head !== undefined; head = this.queue[0]) {
      const wait = this.wait(head.event, head.until)
      if (wait > 0) {
        this.timer = setTimeout(() => { this.run() }, wait)
        return
      }
      this.queue.shift()
      this.deliver(head.event)
    }
  }

  /** A popup closed: what waited for it goes on, once the renderer was told that it is gone. */
  popupGone (): void {
    if (this.queue.length > 0) queueMicrotask(() => { this.run() })
  }

  /** Everything goes now, as where the page loses the focus: a release must not be left behind. */
  flush (): void {
    clearTimeout(this.timer)
    this.timer = undefined
    for (const { event } of this.queue.splice(0)) this.deliver(event)
  }

  drop (): void {
    clearTimeout(this.timer)
    this.timer = undefined
    this.queue = []
    this.sent = undefined
  }
}
