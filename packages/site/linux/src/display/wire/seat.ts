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
    // Pointer, keyboard and touch: the page gives all three.
    wlSeatSend.capabilities(resource, 7)
    wlSeatSend.name(resource, 'seat0')
  }

  input (event: InputEvent): void {
    if (event.type === 'pointer') this.pointer.event(event)
    else if (event.type === 'wheel') this.pointer.wheel(event)
    else if (event.type === 'touch') this.touch.event(event)
    else if (event.type === 'key') this.keyboard.key(event)
    else if (event.type === 'modifiers') this.keyboard.modifiers(event)
    else if (event.type === 'keymap') this.keyboard.keymap(event.text)
    else if (event.type === 'focus') this.keyboard.pageFocus(event.on)
  }

  /** The keyboard goes to this window, and it is the active one. */
  focus (window: Window | undefined): void {
    if (window !== undefined) window.waiting = false
    this.keyboard.focus(window)
  }

  /**
   * A window opens, or an X one asks to come to the front. It takes the keyboard where nothing has it, or where its own program
   * has it, or with `token`, the program whose live activation token it named. Else it waits, so that no key goes astray.
   */
  opened (window: Window, token?: number): void {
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
    this.keyboard.focus(window.parent !== undefined && windows.includes(window.parent) ? window.parent : windows.find(w => w.role === 'toplevel'))
  }

  surfaceGone (surface: Surface): void {
    this.pointer.surfaceGone(surface)
    this.touch.surfaceGone(surface)
  }
}
