// wl_seat: the objects each program holds for the pointer, the keyboard and touch, and where input goes.
import type { InputEvent } from '../../seams.js'
import { type WlSeatRequests, wlSeatSend } from './gen/core.js'
import { Keyboard } from './keyboard.js'
import type { Resource } from './object.js'
import { Pointer } from './pointer.js'
import { Grabs, type Popup } from './popup.js'
import type { Server } from './server.js'
import type { Surface } from './surface.js'
import type { Toplevel } from './toplevel.js'
import { Touch } from './touch.js'
import type { Window } from './windows.js'

export class Seat {
  private readonly server: Server
  readonly pointer: Pointer
  readonly keyboard: Keyboard
  readonly touch: Touch
  readonly popups = new Grabs()

  /** Pointer and keyboard are always there; touch where the page says so, or once a finger has come. */
  private touchscreen = false
  private readonly bound: Resource[] = []

  constructor (server: Server) {
    this.server = server
    this.pointer = new Pointer(server)
    this.keyboard = new Keyboard(server)
    this.touch = new Touch(server)
  }

  bind (resource: Resource): void {
    resource.implement<WlSeatRequests>({
      getPointer: id => { this.pointer.add(id) },
      getKeyboard: id => { this.keyboard.add(id) },
      getTouch: id => { this.touch.add(id) },
      release: () => {},
    }, this)
    this.bound.push(resource)
    resource.onDestroy(() => { this.bound.splice(this.bound.indexOf(resource), 1) })
    wlSeatSend.capabilities(resource, this.touchscreen ? 7 : 3)
    wlSeatSend.name(resource, 'seat0')
  }

  private hasTouch (): void {
    if (this.touchscreen) return
    this.touchscreen = true
    for (const seat of this.bound) wlSeatSend.capabilities(seat, 7)
  }

  input (event: InputEvent): void {
    if (event.type === 'touch' || event.type === 'touchscreen') this.hasTouch()
    if (event.type === 'pointer') this.pointer.event(event)
    else if (event.type === 'wheel') this.pointer.wheel(event)
    else if (event.type === 'touch') this.touch.event(event)
    else if (event.type === 'key') this.keyboard.key(event)
    else if (event.type === 'modifiers') this.keyboard.modifiers(event)
    else if (event.type === 'keymap') this.keyboard.keymap(event.text)
    else if (event.type === 'focus') this.keyboard.pageFocus(event.on)
    else if (event.type === 'unlocked') this.server.constraints.lost()
  }

  /** The window that asked for the keyboard while its own program's menu had it. */
  private asked: Window | undefined

  /** The keyboard goes to this window, and it is the active one. */
  focus (window: Window | undefined): void {
    if (window !== undefined) window.waiting = false
    // "The top most grabbing popup will always have keyboard focus" (xdg_popup.grab): a press on its program's other
    // windows does not take it.
    const menu = this.popups.top?.xdg.window
    const held = menu !== undefined && window !== undefined && this.keyboard.window === menu && window.surface.resource.client === menu.surface.resource.client
    // What the menu kept the keyboard from gets it when the menu closes.
    if (window !== menu || window === undefined) this.asked = held ? window : undefined
    this.keyboard.focus(held ? menu : window)
  }

  /** Whether a window of this surface that opened now would take the keyboard, as `opened` decides: with no token. */
  wouldTake (surface: Surface, parent: Window | undefined): boolean {
    if (!this.keyboard.pageFocused || (parent !== undefined && this.server.windows.hidden(parent))) return false
    const held = this.keyboard.window
    return held === undefined || this.server.programOf(held.surface.resource.client) === this.server.programOf(surface.resource.client)
  }

  /**
   * A window opens, or an X one asks to come to the front. It takes the keyboard where nothing has it, or where its own program
   * has it, or with `token`, the program whose live activation token it named. Else it waits, so that no key goes astray.
   */
  opened (window: Window, token?: number): void {
    // A dialog of a window that is put away is not drawn: it waits in the row, and no key goes to what is not seen.
    if (this.server.windows.hidden(window)) {
      window.waiting = true
      this.server.windows.changed()
      return
    }
    const held = this.keyboard.window
    const owner = held === undefined ? undefined : this.server.programOf(held.surface.resource.client)
    if (owner === undefined || owner === this.server.programOf(window.surface.resource.client) || owner === token) this.focus(window)
    else if (held !== window) {
      window.waiting = true
      this.server.windows.changed()
    }
  }

  startMove (toplevel: Toplevel, serial: number): void { this.pointer.startMove(toplevel, serial) }
  startResize (toplevel: Toplevel, serial: number, edges: number): void { this.pointer.startResize(toplevel, serial, edges) }

  /** The window with the keyboard was put away: the keyboard goes to what is left. */
  windowHidden (): void {
    const window = this.keyboard.window
    if (window !== undefined && this.keyboard.server.windows.hidden(window)) this.windowGone(window)
  }

  popupMapped (popup: Popup): void {
    const window = popup.xdg.window
    if (window !== undefined && this.popups.top === popup) this.keyboard.focus(window)
  }

  windowGone (window: Window): void {
    this.pointer.windowGone(window)
    if (this.keyboard.window !== window) return
    const all = this.keyboard.server.windows
    const windows = [...all.all].reverse().filter(w => !all.hidden(w))
    const asked = this.asked
    if (asked !== undefined && asked !== window && this.popups.holder === undefined && windows.includes(asked)) {
      this.asked = undefined
      this.keyboard.focus(asked)
      return
    }
    this.keyboard.focus(window.parent !== undefined && windows.includes(window.parent) ? window.parent : windows.find(w => w.role === 'toplevel'))
  }

  surfaceGone (surface: Surface): void {
    this.pointer.surfaceGone(surface)
    this.touch.surfaceGone(surface)
  }
}
