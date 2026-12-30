// xdg_popup: placed by its positioner against the parent, with grabs.
import { type XdgPopupRequests, xdgPopupError, xdgPopupSend, xdgWmBaseError } from './gen/shell.js'
import type { Resource } from './object.js'
import { type Rules, Positioner, place } from './positioner.js'
import { dataOf } from './object.js'
import type { Window } from './windows.js'
import type { XdgSurface } from './xdg.js'

export class Popup {
  private rect = { x: 0, y: 0, width: 0, height: 0 }
  private grabbing = false
  done = false

  readonly xdg: XdgSurface
  readonly resource: Resource
  readonly parent: XdgSurface
  private rules: Rules
  constructor (xdg: XdgSurface, resource: Resource, parent: XdgSurface, rules: Rules) {
    this.xdg = xdg
    this.resource = resource
    this.parent = parent
    this.rules = rules
    const server = xdg.server
    resource.implement<XdgPopupRequests>({
      destroy: () => {
        if (this.grabbing && server.seat.popups.topmost(this) !== this) {
          throw resource.error(xdgWmBaseError.notTheTopmostPopup, 'destroyed while a popup above it is there')
        }
      },
      grab: (_seat, serial) => {
        if (this.xdg.window !== undefined) throw resource.error(xdgPopupError.invalidGrab, 'the popup is mapped')
        if (!server.data.allowed(serial, resource.client)) { this.dismiss(); return }
        this.grabbing = true
        server.seat.popups.add(this)
      },
      reposition: (positioner, token) => {
        const next = dataOf(positioner, Positioner).complete()
        if (next === undefined) throw resource.error(xdgWmBaseError.invalidPositioner, 'the positioner is not complete')
        this.rules = next
        xdgPopupSend.repositioned(resource, token)
        this.configure()
      },
    }, this)
    resource.onDestroy(() => {
      server.seat.popups.remove(this)
      server.popups.delete(this)
      xdg.childGone()
      server.hold.popupGone()
    })
  }

  firstConfigure (): void { this.configure() }

  private placed (): Popup['rect'] {
    const over = this.parent.window
    const { width, height } = this.xdg.server.output
    return place(this.rules, { x: -(over?.x ?? 0), y: -(over?.y ?? 0), width, height })
  }

  /** A reactive popup that no longer fits as it was placed is told its new place. */
  reconsider (): void {
    if (!this.rules.reactive || this.done || this.xdg.window === undefined) return
    const next = this.placed()
    if (next.x !== this.rect.x || next.y !== this.rect.y || next.width !== this.rect.width || next.height !== this.rect.height) this.configure(next)
  }

  private configure (rect = this.placed()): void {
    this.rect = rect
    xdgPopupSend.configure(this.resource, this.rect.x, this.rect.y, this.rect.width, this.rect.height)
    this.xdg.configure()
  }

  map (): Window | undefined {
    // "If the parent is a grabbing popup which has already been dismissed, this popup will be immediately dismissed."
    if (this.parent.child instanceof Popup && this.parent.child.done) this.dismiss()
    const over = this.parent.window
    if (over === undefined || this.done) return undefined
    const window = this.xdg.server.windows.create(this.xdg.surface, 'popup', over)
    window.x = over.x + this.rect.x
    window.y = over.y + this.rect.y
    return window
  }

  mapped (_window: Window): void {
    this.xdg.server.popups.add(this)
    if (this.grabbing) this.xdg.server.seat.popupMapped(this)
  }

  updated (window: Window): void {
    const over = this.parent.window
    if (over !== undefined) this.xdg.server.windows.move(window, over.x + this.rect.x, over.y + this.rect.y)
  }

  unmapped (_window: Window): void { this.xdg.server.hold.popupGone() }

  /** A click outside: the program is told to destroy it. */
  dismiss (): void {
    if (this.done) return
    this.done = true
    const window = this.xdg.window
    if (window !== undefined) {
      this.xdg.server.windows.remove(window)
      this.xdg.server.seat.windowGone(window)
    }
    xdgPopupSend.popupDone(this.resource)
  }
}

/** The popups that grab, oldest first. */
export class Grabs {
  private list: Popup[] = []
  add (popup: Popup): void { this.list.push(popup) }
  remove (popup: Popup): void { this.list = this.list.filter(p => p !== popup) }
  /** The newest that was not told it is done. */
  get top (): Popup | undefined { return this.list.findLast(p => !p.done) }
  /** The newest the person can see: its program alone has the pointer. One that is never shown holds nothing. */
  get holder (): Popup | undefined { return this.list.findLast(p => !p.done && p.xdg.window !== undefined) }
  /** The newest popup of the same program, or `popup` itself. */
  topmost (popup: Popup): Popup { return this.list.filter(p => p.resource.client === popup.resource.client).at(-1) ?? popup }
  dismissAll (): void {
    for (const popup of this.list.splice(0).reverse()) popup.dismiss()
  }
}
